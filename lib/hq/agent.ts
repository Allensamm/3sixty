import type { Database } from "@/db/postgres";
import { checkLive, resetLiveCache } from "./live-check";
import { trialState } from "./auth";
import { aiCoverLetter, aiEnabled } from "./ai";
import { discover } from "./discovery";
import { mailEnabled, sendMail } from "./mail";
import { renewalReminders } from "./payments";
import { reportProblem } from "./problems";
import { perfectFit, score, titlePatterns } from "./match";
import { templateCoverLetter } from "./profile";
import type { Profile, Role, User } from "./types";

const day = 86_400_000;
export const TRIAL_TARGET = 100;
const FIRST_DROP = 15;

export async function activity(db: Database, userId: string, kind: string, title: string, body = "", link = "") {
  await db`INSERT INTO hq_activity(id,user_id,kind,title,body,link,created)
    VALUES(${crypto.randomUUID()},${userId},${kind},${title},${body},${link},${Date.now()})`;
}

/**
 * How many matches the agent may have delivered by now.
 * Trial: 15 on day one, then evenly up to 100 by the end of day three.
 */
function allowance(user: User, delivered: number, deliveredToday: number, now: number) {
  const t = trialState(user, now);
  if (!t.active) return 0;
  if (t.paid) return Math.max(0, t.limits.matchesPerDay - deliveredToday);
  const target = Math.min(TRIAL_TARGET, FIRST_DROP + Math.floor((TRIAL_TARGET - FIRST_DROP) * t.elapsed));
  return Math.max(0, target - delivered);
}

/** Ready to apply: a CV on file plus a cover letter (written with 3sixty or uploaded). */
/** Roles matching at least this much of the CV are recommended (best first). */
export const MIN_SCORE = 30;
/** Roles lined up per person: 3sixty keeps up to this many 30–100% matches ready to deliver. */
export const POOL_TARGET = 100;
/** Most roles checked and delivered in one run, so a sweep stays quick even on big plans. */
const MAX_PER_RUN = 60;
export async function applicationReady(db: Database, userId: string) {
  const [r] = await db`SELECT
    EXISTS (SELECT 1 FROM hq_profiles WHERE user_id=${userId}) AS cv,
    EXISTS (SELECT 1 FROM hq_profiles WHERE user_id=${userId} AND length(cover_letter)>80)
      OR EXISTS (SELECT 1 FROM hq_resumes WHERE user_id=${userId} AND length(cover_letter)>80)
      OR EXISTS (SELECT 1 FROM hq_applications WHERE user_id=${userId} AND length(cover_letter)>80) AS letter`;
  return !!(r?.cv && r?.letter);
}

/**
 * Deliver the best undelivered matches (30–100%), 100% fits first, each confirmed with
 * the employer's job system as still hiring just before it goes out. Closed postings are
 * retired; postings that can't be confirmed right now wait for the next run.
 */
async function deliverVerified(db: Database, userId: string, profile: Profile, n: number, now: number, perRun = MAX_PER_RUN) {
  n = Math.min(n, perRun);
  if (n <= 0) return [];
  resetLiveCache();
  const cands = (await db`SELECT r.*, m.score FROM hq_matches m JOIN hq_roles r ON r.id=m.role_id
    WHERE m.user_id=${userId} AND m.delivered IS NULL AND r.open AND m.score>=${MIN_SCORE}
    ORDER BY m.score DESC, r.posted DESC LIMIT ${Math.max(90, n * 6)}`) as (Role & { score: number })[];
  const ranked = cands.map((r) => ({ r, fit: perfectFit(profile, r, now) }))
    .sort((a, b) => Number(b.fit.ok) - Number(a.fit.ok) || b.r.score - a.r.score);
  const out: { role_id: string; score: number; title: string; company: string }[] = [];
  for (let i = 0; i < ranked.length && out.length < n; i += 8) {
    const batch = ranked.slice(i, i + 8);
    const live = await Promise.all(batch.map((x) => checkLive(x.r)));
    for (let j = 0; j < batch.length && out.length < n; j++) {
      const { r, fit } = batch[j];
      if (live[j] === "closed") { await db`UPDATE hq_roles SET open=false,updated=${now} WHERE id=${r.id}`; continue; }
      if (live[j] !== "open") continue;
      if (fit.ok) {
        const reasons = [...fit.reasons, "Hiring right now: checked with the employer"];
        await db`UPDATE hq_matches SET delivered=${now},perfect=true,verified=${now},score=100,reasons=${JSON.stringify(reasons)}::jsonb
          WHERE user_id=${userId} AND role_id=${r.id} AND delivered IS NULL`;
        out.push({ role_id: r.id, score: 100, title: r.title, company: r.company });
      } else {
        await db`UPDATE hq_matches SET delivered=${now},verified=${now},reasons=reasons || ${JSON.stringify(["Hiring right now: checked with the employer"])}::jsonb
          WHERE user_id=${userId} AND role_id=${r.id} AND delivered IS NULL`;
        out.push({ role_id: r.id, score: r.score, title: r.title, company: r.company });
      }
    }
  }
  return out;
}

export async function runAgent(db: Database, user: User, opts: { rescore?: boolean; maxLetters?: number } = {}) {
  const now = Date.now();
  const [p] = await db`SELECT doc,cv_text FROM hq_profiles WHERE user_id=${user.id}`;
  if (!p) return { matched: 0, delivered: 0, applied: 0, prepared: 0, pool: 0 };
  const profile = p.doc as Profile;
  const cursor = opts.rescore ? 0 : user.agent_cursor;

  // 1. Score new roles against the CV.
  const patterns = titlePatterns(profile);
  let matched = 0,
    maxSeen = cursor;
  if (patterns.length) {
    // Only what scoring reads, with the description trimmed: the same result for a fraction
    // of the data, which matters when many people upload CVs at once.
    const roles = (await db`SELECT id,company,title,location,remote,department,left(detail,900) AS detail,salary,posted,seen
      FROM hq_roles WHERE open AND seen>${cursor}
      AND title ILIKE ANY(${patterns}::text[]) ORDER BY seen DESC LIMIT 6000`) as Role[];
    // Employers often post one opening per city. Keep one match per company + title:
    // the best-scoring location, and none if the user already has that opening.
    const key = (company: string, title: string) => (company + "|" + title).toLowerCase().replace(/\s+/g, " ").trim();
    const knownKeys = new Map(
      ((await db`SELECT r.company,r.title,m.role_id FROM hq_matches m JOIN hq_roles r ON r.id=m.role_id WHERE m.user_id=${user.id}`) as { company: string; title: string; role_id: string }[])
        .map((x) => [key(x.company, x.title), x.role_id]),
    );
    const best = new Map<string, { role_id: string; score: number; reasons: string[] }>();
    for (const r of roles) {
      maxSeen = Math.max(maxSeen, r.seen);
      const s = score(profile, r, now);
      if (!s || s.score < MIN_SCORE) continue;
      const k = key(r.company, r.title);
      const existing = knownKeys.get(k);
      if (existing && existing !== r.id) continue;
      if ((best.get(k)?.score ?? -1) < s.score) best.set(k, { role_id: r.id, score: s.score, reasons: s.reasons });
    }
    const rows = [...best.values()];
    for (let i = 0; i < rows.length; i += 500) {
      const out = await db.query(
        `INSERT INTO hq_matches(user_id,role_id,score,reasons,created)
         SELECT $1,role_id,score,reasons,$2 FROM jsonb_to_recordset($3::jsonb) AS m(role_id text,score int,reasons jsonb)
         ON CONFLICT(user_id,role_id) DO UPDATE SET score=EXCLUDED.score,reasons=EXCLUDED.reasons
         RETURNING (xmax = 0) AS inserted`,
        [user.id, now, JSON.stringify(rows.slice(i, i + 500))],
      );
      matched += (out as { inserted: boolean }[]).filter((x) => x.inserted).length;
    }
  }
  if (!maxSeen) maxSeen = now;
  await db`UPDATE hq_users SET agent_run=${now},agent_cursor=GREATEST(${maxSeen},agent_cursor) WHERE id=${user.id}`;

  // 2. Deliver the best undelivered matches within the plan's allowance.
  const [counts] = await db`SELECT COUNT(*) FILTER (WHERE delivered IS NOT NULL) AS total,
    COUNT(*) FILTER (WHERE delivered>${now - day}) AS today FROM hq_matches WHERE user_id=${user.id}`;
  const quota = allowance(user, counts.total, counts.today, now);
  let delivered: { role_id: string; score: number; title: string; company: string }[] = [];
  // The plan sets how many a day (the trial is paced to 100 over 3 days).
  // Orbit has no daily cap, so each of its sweeps can deliver more.
  if (quota > 0) delivered = await deliverVerified(db, user.id, profile, quota, now, trialState(user, now).limits.priority >= 3 ? 150 : MAX_PER_RUN);
  if (delivered.length) {
    delivered.sort((a, b) => b.score - a.score);
    const top = delivered.slice(0, 3).map((d) => `${d.title} at ${d.company}`).join(" · ");
    const perfect = delivered.filter((d) => d.score === 100).length;
    await activity(db, user.id, "match", `${delivered.length} new role${delivered.length > 1 ? "s" : ""} matched to your CV, all still hiring`,
      (perfect ? `${perfect} you match 100%. ` : "") + top, "/jobs?view=matches");
    for (const d of delivered.filter((d) => d.score >= 85).slice(0, 3))
      await activity(db, user.id, "strong", `Strong match · ${d.score}%`, `${d.title} at ${d.company}`, "/jobs?view=matches&role=" + encodeURIComponent(d.role_id));
  }

  // 3. Autopilot: prepare (and where possible send) applications for top matches.
  let applied = 0,
    prepared = 0;
  if (user.autopilot && trialState(user, now).active) {
    const [{ n }] = await db`SELECT COUNT(*) AS n FROM hq_applications WHERE user_id=${user.id} AND by_agent AND created>${now - day}`;
    // The user's own daily limit, capped by what their plan includes.
    const cap = Math.min(user.daily_cap, trialState(user, now).limits.autopilotPerDay);
    const room = Math.min(Math.max(0, cap - n), opts.maxLetters ?? 5);
    if (room > 0) {
      const picks = (await db`SELECT r.* FROM hq_matches m JOIN hq_roles r ON r.id=m.role_id
        WHERE m.user_id=${user.id} AND m.delivered IS NOT NULL AND m.status='new' AND r.open AND m.score>=${user.autopilot_min}
        AND NOT EXISTS (SELECT 1 FROM hq_applications a WHERE a.user_id=m.user_id AND a.role_id=m.role_id)
        ORDER BY m.score DESC LIMIT ${room}`) as Role[];
      for (const r of picks) {
        const result = await apply(db, user, profile, p.cv_text, r, true);
        if (result.status === "sent") applied++;
        else prepared++;
      }
    }
  }
  // How many open roles match this CV (30–100%), capped at 100: the user's lined-up pipeline.
  const [{ pool }] = await db`SELECT COUNT(*) AS pool FROM (SELECT 1 FROM hq_matches m JOIN hq_roles r ON r.id=m.role_id
    WHERE m.user_id=${user.id} AND r.open AND m.score>=${MIN_SCORE} AND m.status<>'dismissed' LIMIT ${POOL_TARGET}) x`;
  return { matched, delivered: delivered.length, applied, prepared, pool: Number(pool) };
}

/** Create an application with a tailored cover letter; email it when the posting accepts email applications. */
export async function apply(db: Database, user: User, profile: Profile, cv: string, role: Role, byAgent: boolean) {
  const now = Date.now();
  let letter: string;
  try {
    letter = aiEnabled() ? await aiCoverLetter(profile, cv, role) : templateCoverLetter(profile, role);
  } catch (e) {
    console.warn("Cover letter fallback", e instanceof Error ? e.message : e);
    letter = templateCoverLetter(profile, role);
  }
  let status: "prepared" | "sent" = "prepared",
    method: "email" | "portal" = "portal";
  if (role.contact_email && user.email_apply && mailEnabled()) {
    const [file] = await db`SELECT encode(cv_file,'base64') AS b64,cv_name FROM hq_profiles WHERE user_id=${user.id}`;
    try {
      await sendMail({
        to: role.contact_email,
        subject: `Application: ${role.title} — ${profile.name || user.name}`,
        text: letter + `\n\n—\nRole: ${role.url}`,
        replyTo: user.email,
        fromName: profile.name || user.name,
        attachment: file?.b64 ? { filename: file.cv_name || "CV.pdf", content: Buffer.from(file.b64, "base64") } : undefined,
      });
      status = "sent";
      method = "email";
    } catch (e) {
      console.warn("Application email failed", e instanceof Error ? e.message : e);
    }
  }
  const id = crypto.randomUUID();
  await db.transaction([
    db`INSERT INTO hq_applications(id,user_id,role_id,title,company,url,status,method,cover_letter,by_agent,created,updated)
      VALUES(${id},${user.id},${role.id},${role.title},${role.company},${role.apply_url || role.url},${status},${method},${letter},${byAgent},${now},${now})
      ON CONFLICT(user_id,role_id) DO UPDATE SET cover_letter=EXCLUDED.cover_letter,updated=EXCLUDED.updated`,
    db`UPDATE hq_matches SET status='applied' WHERE user_id=${user.id} AND role_id=${role.id}`,
  ]);
  await activity(
    db, user.id, "applied",
    status === "sent" ? `Applied to ${role.title} at ${role.company}` : `Application ready · ${role.title} at ${role.company}`,
    status === "sent"
      ? "3sixty emailed your tailored cover letter and CV to the hiring team. Replies come straight to your inbox."
      : "Cover letter written and tailored. Open the employer's page to submit in one step.",
    "/jobs?view=applications",
  );
  return { id, status, letter };
}

/** Make sure there are roles to match against: on a fresh install, scan a first slice of boards now. */
let stocked = 0;
export async function ensureRoles(db: Database) {
  if (Date.now() - stocked < 5 * 60_000) return; // checked recently: the catalogue is stocked
  const [{ n }] = await db`SELECT COUNT(*) AS n FROM hq_roles WHERE open`;
  if (n > 500) { stocked = Date.now(); return; }
  await discover(db, { budgetMs: 45_000, concurrency: 40 });
}

/** Scheduled entry point: refresh boards, then run every active user's agent. */
export async function runAll(db: Database, budgetMs = 270_000) {
  const started = Date.now();
  const scan = await discover(db, { budgetMs: Math.floor(budgetMs * 0.6) });
  // Higher plans go first in every sweep ("swept with priority" / "first in line").
  const users = (await db`SELECT u.* FROM hq_users u JOIN hq_profiles p ON p.user_id=u.id
    WHERE (u.plan_until>${started} OR u.trial_ends>${started})
    ORDER BY CASE WHEN u.plan_until>${started} THEN CASE u.plan_tier WHEN 'executive' THEN 3 WHEN 'headhunter' THEN 3 ELSE 1 END ELSE 0 END DESC, u.agent_run
    LIMIT 500`) as User[];
  let ran = 0;
  for (const u of users) {
    if (Date.now() - started > budgetMs) break;
    try {
      await runAgent(db, u, { maxLetters: 3 });
      ran++;
    } catch (e) {
      console.error("Agent run failed for a user", e instanceof Error ? e.message : e);
      await reportProblem(db, "matching", e, u.id);
    }
  }
  const reminders = await renewalReminders(db).catch(() => 0);
  return { scan, users: ran, of: users.length, reminders };
}
