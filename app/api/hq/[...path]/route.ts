import { getDatabase, type Database } from "@/db/postgres";
import {
  clearFailures, createSession, currentUser, destroySession, hashPassword, isAdmin,
  isCron, recordFailure, throttled, trialState, TRIAL_DAYS, verifyPassword,
} from "@/lib/hq/auth";
import { activity, applicationReady, apply, ensureRoles, runAgent, runAll, TRIAL_TARGET } from "@/lib/hq/agent";
import { aiEnabled, aiProfile, aiResume } from "@/lib/hq/ai";
import { cardEnabled, recheckCheckouts, settleCheckout, startCheckout } from "@/lib/hq/bachs";
import { saveTransferProof, unmatchedDeposits } from "@/lib/hq/grey";
import { confirmPayment, myPayments, PaymentError, paymentQueue, rejectPayment } from "@/lib/hq/payments";
import { readable } from "@/lib/hq/cv-text";
import { intake, IntakeError, safeName } from "@/lib/hq/cv-intake";
import { benefits, cancelReview, claim, deliver, deliverNote, deliverStudio, requestPrep, type Kind, isReviewer, listReviews, queue, renderCv, REVIEW_HOURS, ReviewError, reviewFile, saveDraft, studio, submitReview, version } from "@/lib/hq/reviews";
import { recentLogins, userDetail, users } from "@/lib/hq/admin";
import { allPayments, command } from "@/lib/hq/command";
import { listProblems, reportProblem, resolveProblem } from "@/lib/hq/problems";
import { elsewhere, searchGigs, termsFrom } from "@/lib/hq/gigs";
import { checkCv } from "@/lib/hq/cv-check";
import { clientIp, isBanned, lockdown, logEvent, overLimit, securityOverview, setLockdown } from "@/lib/hq/security";
import { createVerifyToken, useVerifyToken, wantsElevation } from "@/lib/hq/auth";
import { fullPosting } from "@/lib/hq/job-posting";
import { unzipEntry } from "@/lib/hq/cv-text";
import { zipEntries } from "@/lib/hq/file-guard";
import { discover, discoveryStats } from "@/lib/hq/discovery";
import { mailEnabled, sendMail } from "@/lib/hq/mail";
import { heuristicProfile, templateResume } from "@/lib/hq/profile";
import { scanSignals } from "@/lib/hq/signals";
import type { Profile, Role, User } from "@/lib/hq/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const body = async (req: Request) => {
  const v = await req.json().catch(() => null);
  if (!v || typeof v !== "object") throw new HttpError(400, "Invalid request");
  return v as Record<string, unknown>;
};
const str = (v: unknown, max: number, min = 0) => {
  if (typeof v !== "string") throw new HttpError(400, "Invalid request");
  const s = v.trim();
  if (s.length < min || s.length > max) throw new HttpError(400, "Invalid request");
  return s;
};
const emailRe = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;

async function need(db: Database) {
  const user = await currentUser(db);
  if (!user) throw new HttpError(401, "Please sign in");
  return user;
}
function active(user: User) {
  if (!trialState(user).active)
    throw new HttpError(402, "Your free trial has ended. Upgrade to keep 3sixty working.");
}
async function profileOf(db: Database, user: User) {
  const [p] = await db`SELECT doc,cv_text FROM hq_profiles WHERE user_id=${user.id}`;
  if (!p) throw new HttpError(409, "Upload your CV first");
  return { profile: p.doc as Profile, cv: p.cv_text as string };
}
async function roleById(db: Database, id: string) {
  const [r] = await db`SELECT * FROM hq_roles WHERE id=${id}`;
  if (!r) throw new HttpError(404, "That role is no longer listed");
  return r as Role;
}

// Stored files are always downloaded, never rendered, and can't run as a page.
function download(bytes: Buffer, name: string, mime: string) {
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": mime || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeName(name)}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Cache-Control": "no-store",
    },
  });
}

// ── Read endpoints ────────────────────────────────────────────────────────────
async function GETroute(req: Request, path: string[], db: Database) {
  const url = new URL(req.url),
    route = path.join("/");
  if (route === "cron") {
    if (!isCron(req)) { await logEvent(db, clientIp(req), null, "bad_cron", "cron called without the secret"); throw new HttpError(401, "Unauthorized"); }
    if ((await lockdown(db)).on) return json({ locked: true });
    await recheckCheckouts(db).catch((e) => console.error("checkout recheck", e));
    const result = await runAll(db);
    const signals = await scanSignals(db);
    return json({ ...result, signals });
  }
  if (route === "public-stats") return json(await discoveryStats(db));
  if (route === "auth/verify") {
    const ok = await useVerifyToken(db, url.searchParams.get("token") || "");
    return Response.redirect(new URL(ok ? "/jobs?verified=1" : "/jobs?verified=0", url.origin), 303);
  }

  const user = await need(db);
  const now = Date.now();
  if (route === "me") {
    if (now - (user.last_seen || 0) > 5 * 60_000) await db`UPDATE hq_users SET last_seen=${now} WHERE id=${user.id}`;
    const [profile] = await db`SELECT doc,cv_name,updated,ai,cover_name,length(cover_letter) AS cover_len FROM hq_profiles WHERE user_id=${user.id}`;
    const [c] = await db`SELECT
      (SELECT COUNT(*) FROM hq_matches WHERE user_id=${user.id} AND delivered IS NOT NULL) AS delivered,
      (SELECT COUNT(*) FROM hq_matches WHERE user_id=${user.id} AND delivered IS NULL) AS waiting,
      (SELECT COUNT(*) FROM hq_matches WHERE user_id=${user.id} AND delivered>${now - 86_400_000}) AS today,
      (SELECT COUNT(*) FROM hq_matches WHERE user_id=${user.id} AND delivered IS NOT NULL AND score>=85) AS strong,
      (SELECT COUNT(*) FROM hq_applications WHERE user_id=${user.id}) AS applications,
      (SELECT COUNT(*) FROM hq_applications WHERE user_id=${user.id} AND status IN ('interview','offer')) AS interviews,
      (SELECT COUNT(*) FROM hq_applications WHERE user_id=${user.id} AND by_agent AND created>${now - 86_400_000}) AS auto_today,
      (SELECT COUNT(*) FROM hq_activity WHERE user_id=${user.id} AND NOT read) AS unread,
      (SELECT COUNT(*) FROM hq_signals WHERE user_id=${user.id} AND status='new') AS signals,
      (SELECT COUNT(*) FROM hq_resumes WHERE user_id=${user.id}) AS resumes,
      (SELECT COUNT(*) FROM hq_reviews WHERE user_id=${user.id} AND status IN ('submitted','in_review')) AS reviews_open,
      (SELECT COUNT(*) FROM hq_reviews WHERE ${isReviewer(user)} AND status IN ('submitted','in_review')) AS queue,
      (SELECT COUNT(*) FROM hq_payments WHERE ${isAdmin(user)} AND status='pending' AND method<>'bachs') AS payments_pending`;
    return json({
      user: {
        id: user.id, name: user.name, email: user.email, plan: user.plan, autopilot: user.autopilot,
        autopilot_min: user.autopilot_min, daily_cap: user.daily_cap, email_apply: user.email_apply,
        digest: user.digest, agent_run: user.agent_run, admin: isAdmin(user), reviewer: isReviewer(user),
      },
      trial: { ...trialState(user, now), target: TRIAL_TARGET, ends: user.trial_ends },
      profile: profile ? { ...profile.doc, cv_name: profile.cv_name, updated: profile.updated, ai: profile.ai } : null,
      cover: profile && profile.cover_len > 80 ? { name: profile.cover_name || "Your cover letter" } : null,
      ready: await applicationReady(db, user.id),
      daily: trialState(user, now).paid ? trialState(user, now).limits.matchesPerDay : 10,
      counts: c,
      world: await discoveryStats(db),
      features: { ai: aiEnabled(), mail: mailEnabled(), billing: cardEnabled() },
      verify: { verified: user.email_verified > 0, needed: wantsElevation(user) },
    });
  }
  if (route === "matches") {
    active(user);
    const view = url.searchParams.get("view") || "new";
    const page = Math.max(0, Math.min(500, Number(url.searchParams.get("page")) || 0));
    const q = (url.searchParams.get("q") || "").slice(0, 100);
    const remote = url.searchParams.get("remote") === "1";
    const status = view === "saved" ? "saved" : view === "applied" ? "applied" : view === "dismissed" ? "dismissed" : "new";
    const rows = await db`SELECT r.*,m.score,m.reasons,m.delivered,m.status,m.perfect,m.verified,a.status AS application
      FROM hq_matches m JOIN hq_roles r ON r.id=m.role_id
      LEFT JOIN hq_applications a ON a.user_id=m.user_id AND a.role_id=m.role_id
      WHERE m.user_id=${user.id} AND m.delivered IS NOT NULL AND m.status=${status}
        AND (${q}='' OR strpos(lower(r.title||' '||r.company||' '||r.location),lower(${q}))>0)
        AND (NOT ${remote} OR r.remote)
      ORDER BY m.delivered DESC, m.score DESC, r.id LIMIT 24 OFFSET ${page * 24}`;
    return json({ matches: rows, page, more: rows.length === 24 });
  }
  if (route === "role") {
    active(user);
    const id = url.searchParams.get("id") || "";
    const [r] = await db`SELECT r.*,m.score,m.reasons,m.delivered,m.status FROM hq_roles r
      JOIN hq_matches m ON m.role_id=r.id AND m.user_id=${user.id} WHERE r.id=${id}`;
    if (!r) throw new HttpError(404, "Role not found");
    return json(r);
  }
  if (route === "activity") {
    const rows = await db`SELECT id,kind,title,body,link,created,read FROM hq_activity
      WHERE user_id=${user.id} ORDER BY created DESC LIMIT 60`;
    return json({ activity: rows });
  }
  if (route === "applications")
    return json({ applications: await db`SELECT * FROM hq_applications WHERE user_id=${user.id} ORDER BY updated DESC LIMIT 300` });
  if (route === "resumes")
    return json({ resumes: await db`SELECT id,title,role_id,ai,created FROM hq_resumes WHERE user_id=${user.id} ORDER BY created DESC LIMIT 50` });
  if (route === "resume") {
    const [r] = await db`SELECT * FROM hq_resumes WHERE id=${url.searchParams.get("id") || ""} AND user_id=${user.id}`;
    if (!r) throw new HttpError(404, "Resume not found");
    return json(r);
  }
  if (route === "signals") {
    active(user);
    const [services, signals] = await Promise.all([
      db`SELECT id,label,keywords,checked FROM hq_services WHERE user_id=${user.id} ORDER BY created`,
      db`SELECT * FROM hq_signals WHERE user_id=${user.id} AND status<>'dismissed' ORDER BY posted DESC LIMIT 100`,
    ]);
    return json({ services, signals });
  }
  if (route === "cv") {
    const [f] = await db`SELECT encode(cv_file,'base64') AS b64,cv_mime,cv_name FROM hq_profiles WHERE user_id=${user.id}`;
    if (!f?.b64) throw new HttpError(404, "No CV file stored");
    return download(Buffer.from(f.b64, "base64"), f.cv_name, f.cv_mime);
  }
  if (route === "gigs/me") {
    const [g] = await db`SELECT mode,cv_name,doc,saved_query,updated FROM hq_gig_profiles WHERE user_id=${user.id}`;
    const [p] = await db`SELECT cv_name,doc,updated FROM hq_profiles WHERE user_id=${user.id}`;
    const brief = (d: Profile | null, name: string | null, updated: number | null) =>
      d ? { name, updated, headline: d.headline, titles: (d.targetTitles ?? []).slice(0, 4), skills: (d.skills ?? []).slice(0, 12) } : null;
    return json({
      user: { name: user.name, email: user.email },
      mode: g?.mode === "own" && g?.doc ? "own" : "jobs",
      jobsCv: brief(p?.doc ?? null, p?.cv_name ?? null, p?.updated ?? null),
      gigCv: brief(g?.doc ?? null, g?.cv_name ?? null, g?.updated ?? null),
      saved_query: g?.saved_query ?? "",
      jobsAccess: trialState(user, now).active,
    });
  }
  if (route === "benefits") return json(await benefits(db, user));
  if (route === "reviews") return json({ reviews: await listReviews(db, user), hours: trialState(user).limits.reviewHours ?? REVIEW_HOURS });
  if (route === "payments") return json({ payments: await myPayments(db, user) });
  if (route === "admin/payments") {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    const [payments, deposits] = await Promise.all([paymentQueue(db), unmatchedDeposits(db)]);
    return json({ payments, deposits });
  }
  if (route === "admin/payment/receipt") {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    const [p] = await db`SELECT receipt_mime,encode(receipt,'base64') AS data FROM hq_payments
      WHERE id=${url.searchParams.get("id")} AND receipt_mime IS NOT NULL`;
    if (!p) throw new HttpError(404, "Receipt not found");
    return download(Buffer.from(p.data, "base64"), "transfer-receipt." + p.receipt_mime.split("/")[1], p.receipt_mime);
  }
  if (route === "review/file") {
    const w = url.searchParams.get("which");
    const which = w === "result" ? "result" : w === "docx" ? "docx" : "cv";
    const f = await reviewFile(db, user, url.searchParams.get("id") || "", which);
    return download(f.bytes, f.name, f.mime);
  }
  if (route === "admin/reviews") {
    if (!isReviewer(user)) throw new HttpError(403, "Reviewers only");
    return json({ reviews: await queue(db) });
  }
  // ── Admin CRM ──
  if (route === "admin/studio") {
    if (!isReviewer(user)) throw new HttpError(403, "Reviewers only");
    return json(await studio(db, user, url.searchParams.get("id") || ""));
  }
  if (route === "admin/studio/version") {
    if (!isReviewer(user)) throw new HttpError(403, "Reviewers only");
    return json({ draft: await version(db, url.searchParams.get("id") || "", Math.max(0, Math.min(30, Number(url.searchParams.get("i")) || 0))) });
  }
  if (route === "admin/security") {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    return json(await securityOverview(db));
  }
  if (route.startsWith("admin/crm/")) {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    if (route === "admin/crm/command") return json(await command(db, Number(url.searchParams.get("days"))));
    if (route === "admin/crm/payments") return json({ payments: await allPayments(db), deposits: await unmatchedDeposits(db) });
    if (route === "admin/crm/problems") return json({ problems: await listProblems(db) });
    if (route === "admin/crm/users")
      return json({ users: await users(db, (url.searchParams.get("q") || "").slice(0, 80), url.searchParams.get("filter") || "all", Number(url.searchParams.get("page")) || 0) });
    if (route === "admin/crm/user") {
      const d = await userDetail(db, url.searchParams.get("id") || "");
      if (!d) throw new HttpError(404, "User not found");
      return json(d);
    }
    if (route === "admin/crm/logins") return json({ logins: await recentLogins(db) });
  }
  throw new HttpError(404, "Unknown endpoint");
}

/** Who hit an error, if we can tell. */
const whoami = (db: Database) => currentUser(db).then((u) => u?.id ?? null, () => null);

// ── Write endpoints ───────────────────────────────────────────────────────────
async function POSTroute(req: Request, path: string[], db: Database) {
  const route = path.join("/"),
    url = new URL(req.url);
  if (route === "cron") return GETroute(req, path, db);
  const origin = req.headers.get("origin");
  const ip = clientIp(req);
  if (origin && origin !== url.origin) { await logEvent(db, ip, null, "bad_origin", `${route} from ${origin.slice(0, 100)}`); throw new HttpError(403, "Cross-origin request rejected"); }

  if (route === "auth/signup") {
    const v = await body(req);
    const name = str(v.name, 80, 1),
      email = str(v.email, 254).toLowerCase(),
      password = str(v.password, 200, 8);
    if (!emailRe.test(email)) throw new HttpError(400, "Enter a valid email address");
    // At most 20 new accounts per network address per hour (stops scripted sign-ups).
    // Loopback (this machine, e.g. local testing) is exempt; it never occurs behind Vercel.
    if (ip && !/^(::1|::ffff:127\.|127\.)/.test(ip)) {
      const [r] = await db`INSERT INTO hq_login_attempts(key,failures,window_start) VALUES(${"signup|" + ip},1,${Date.now()})
        ON CONFLICT(key) DO UPDATE SET failures=CASE WHEN hq_login_attempts.window_start<${Date.now() - 3_600_000} THEN 1 ELSE hq_login_attempts.failures+1 END,
          window_start=CASE WHEN hq_login_attempts.window_start<${Date.now() - 3_600_000} THEN ${Date.now()} ELSE hq_login_attempts.window_start END
        RETURNING failures`;
      if (r.failures > 20) throw new HttpError(429, "Too many new accounts from this network. Try again in an hour.");
    }
    const [exists] = await db`SELECT 1 FROM hq_users WHERE email=${email}`;
    if (exists) throw new HttpError(409, "An account with this email already exists. Sign in instead.");
    const id = crypto.randomUUID(),
      now = Date.now();
    await db`INSERT INTO hq_users(id,email,name,pass_hash,created,trial_ends)
      VALUES(${id},${email},${name},${await hashPassword(password)},${now},${now + TRIAL_DAYS * 86_400_000})`;
    await activity(db, id, "system", `Welcome to 3sixty, ${name.split(" ")[0]}`,
      `Your ${TRIAL_DAYS}-day trial has started. Upload your CV and 3sixty starts hunting across the market.`, "/jobs?view=profile");
    await createSession(db, id, "signup");
    if (mailEnabled()) {
      const token = await createVerifyToken(db, id);
      await sendMail({ to: email, subject: "Confirm your email for 3sixty", text: `Hi ${name.split(" ")[0]},\n\nConfirm this is your email address:\n${url.origin}/api/hq/auth/verify?token=${token}\n\nThe link works for 24 hours. If you didn't sign up for 3sixty, ignore this email.\n\n— 3sixty` }).catch(() => {});
    }
    return json({ ok: true });
  }
  if (route === "auth/login") {
    const v = await body(req);
    const email = str(v.email, 254).toLowerCase(),
      password = str(v.password, 200, 1);
    const key = email + "|" + ip;
    if (await throttled(db, key)) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
    const [u] = await db`SELECT id,pass_hash FROM hq_users WHERE email=${email}`;
    if (!u || !(await verifyPassword(password, u.pass_hash))) {
      await recordFailure(db, key);
      throw new HttpError(401, "That email and password don't match.");
    }
    await clearFailures(db, key);
    await createSession(db, u.id);
    return json({ ok: true });
  }
  if (route === "auth/logout") {
    await destroySession(db);
    return json({ ok: true });
  }
  // Free public ATS checker (/free-ats-cv-checker): pasted CV + pasted job description in,
  // the same scored check members get out. Nothing is stored. 20 checks per network per hour.
  if (route === "tools/ats-check") {
    if (ip && !/^(::1|::ffff:127\.|127\.)/.test(ip) && (await overLimit(db, "ats|" + ip, 20, 3_600_000))) {
      await logEvent(db, ip, null, "rate_limited", route);
      throw new HttpError(429, "You’ve run a lot of checks. Try again in an hour, or start free for unlimited checks.");
    }
    const v = await body(req);
    const cvText = str(v.cvText, 60_000, 150), jobText = str(v.jobText, 30_000, 150);
    const jobTitle = typeof v.jobTitle === "string" ? v.jobTitle.trim().slice(0, 150) : "";
    const cvName = typeof v.cvName === "string" && v.cvName.trim() ? safeName(v.cvName.trim().slice(0, 120)) : "Pasted CV";
    const mime = typeof v.mime === "string" && /^(application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/plain)$/.test(v.mime) ? v.mime : "text/plain";
    const HEAD = /^(about( the)?( role| job| team| you| us)?|requirements|minimum requirements|qualifications|basic qualifications|preferred qualifications|responsibilities|key responsibilities|what you('|’)ll do|what you('|’)ll bring|what we('|’)re looking for|who you are|you have|you will|nice to have|bonus( points)?|must have|must-haves|skills|benefits|perks|the role|job description|your role|your impact)\s*:?$/i;
    const text = jobText.replace(/\r/g, "").split("\n").map((l) => { const x = l.trim(); return HEAD.test(x) ? "## " + x.replace(/:$/, "") : x.replace(/^[-*•▪◦·]\s*/, "• "); }).join("\n");
    const title = jobTitle || text.split("\n").find((l) => l && !l.startsWith("##") && l.length < 90)?.replace(/^•\s*/, "") || "";
    const result = checkCv({ text: cvText, name: cvName, mime }, null, { text, sections: [], source: "stored" }, title);
    return json({ result });
  }

  const user = await need(db);
  // Per-user limits on anything costly (outside APIs, file processing, AI, payments).
  const limit = async (name: string, max: number, minutes: number) => {
    if (await overLimit(db, `${name}|${user.id}`, max, minutes * 60_000)) {
      await logEvent(db, ip, user.id, "rate_limited", name);
      throw new HttpError(429, "You're doing that too often. Please wait a few minutes and try again.");
    }
  };
  const LIMITS: Record<string, [number, number]> = {
    "gigs/search": [30, 10], "jobs/check": [30, 10], "agent/run": [12, 10], cv: [10, 60], "gigs/cv": [10, 60], "cover-letter": [10, 60],
    review: [10, 60], "billing/pay": [10, 60], "billing/proof": [12, 60], resume: [20, 60], apply: [60, 60], "signals/scan": [10, 60], "auth/verify/send": [3, 60],
  };
  if (LIMITS[route]) await limit(route, ...LIMITS[route]);
  if (route === "auth/verify/send") {
    if (user.email_verified > 0) return json({ ok: true, verified: true });
    if (!mailEnabled()) throw new HttpError(503, "Email isn't set up yet, so verification links can't be sent.");
    const token = await createVerifyToken(db, user.id);
    await sendMail({ to: user.email, subject: "Confirm your email for 3sixty", text: `Confirm this is your email address:\n${url.origin}/api/hq/auth/verify?token=${token}\n\nThe link works for 24 hours.\n\n— 3sixty` });
    return json({ ok: true });
  }
  // ── Admin security controls ──
  if (route.startsWith("admin/crm/")) {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    const v = await body(req);
    if (route === "admin/crm/resolve") {
      await resolveProblem(db, str(v.detail, 300, 1), typeof v.user === "string" ? v.user : null);
      return json({ ok: true });
    }
    if (route === "admin/crm/check-payment") {
      const [p] = await db`SELECT claimed_reference FROM hq_payments WHERE id=${str(v.id, 64, 1)} AND method='bachs'`;
      if (!p?.claimed_reference) throw new HttpError(409, "This checkout is too old to check from here. Search its reference in Bachs.");
      return json({ result: await settleCheckout(db, p.claimed_reference) });
    }
    const id = str(v.id, 64, 1);
    if (route === "admin/crm/extend") {
      const days = Number(v.days), now = Date.now();
      if (![3, 7, 30].includes(days)) throw new HttpError(400, "Choose 3, 7 or 30 days");
      // Adds to a running plan, or else to the trial.
      const [u] = await db`UPDATE hq_users SET
        plan_until=CASE WHEN plan_until>${now} THEN plan_until+${days * 86_400_000}::bigint ELSE plan_until END,
        trial_ends=CASE WHEN plan_until>${now} THEN trial_ends ELSE GREATEST(trial_ends,${now})+${days * 86_400_000}::bigint END
        WHERE id=${id} RETURNING email`;
      if (!u) throw new HttpError(404, "User not found");
      await activity(db, id, "system", `You've been given ${days} extra days`, "A gift from the 3sixty team. Enjoy.", "/jobs");
      await logEvent(db, ip, user.id, "admin_action", `Gave ${u.email} ${days} extra days`);
      return json({ ok: true });
    }
    if (route === "admin/crm/signout") {
      const out = await db`DELETE FROM hq_sessions WHERE user_id=${id} RETURNING user_id`;
      await logEvent(db, ip, user.id, "admin_action", `Signed out user ${id} (${out.length} sessions)`);
      return json({ ok: true });
    }
    throw new HttpError(404, "Unknown endpoint");
  }
  if (route.startsWith("admin/security/")) {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    const v = await body(req);
    if (route === "admin/security/lockdown") {
      const on = v.on === true;
      await setLockdown(db, on, user.email, typeof v.reason === "string" ? v.reason.slice(0, 200) : "");
      await logEvent(db, ip, user.id, "lockdown", on ? "Lockdown ON" : "Lockdown OFF");
      return json({ on });
    }
    if (route === "admin/security/signout-all") {
      const out = await db`DELETE FROM hq_sessions WHERE user_id<>${user.id} RETURNING user_id`;
      await logEvent(db, ip, user.id, "admin_action", `Signed out ${out.length} sessions`);
      return json({ signedOut: out.length });
    }
    if (route === "admin/security/unban") {
      await db`DELETE FROM hq_bans WHERE ip=${str(v.ip, 64, 1)}`;
      await logEvent(db, ip, user.id, "admin_action", `Unbanned ${v.ip}`);
      return json({ ok: true });
    }
    if (route === "admin/security/ban") {
      await db`INSERT INTO hq_bans(ip,until,reason,at) VALUES(${str(v.ip, 64, 1)},${Date.now() + 7 * 86_400_000},${"Banned by " + user.email},${Date.now()})
        ON CONFLICT(ip) DO UPDATE SET until=EXCLUDED.until, reason=EXCLUDED.reason`;
      await logEvent(db, ip, user.id, "admin_action", `Banned ${v.ip}`);
      return json({ ok: true });
    }
  }
  if (route === "cv") {
    active(user);
    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "Send the CV as a file or pasted text");
    const file = form.get("file"),
      field = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)).trim() : "");
    let text = field("text"),
      name = "Pasted CV.txt",
      mime = "text/plain",
      bytes: Buffer | null = null,
      kind = "text",
      image = false;
    if (file instanceof File && file.size) {
      const got = await intake(file, field("clientText"));
      ({ bytes, name, mime, kind, image, text } = got);
    } else if (text.length > 100_000) throw new HttpError(413, "That's longer than any CV. Paste just the CV text.");
    const pdf = kind === "pdf" && bytes ? bytes.toString("base64") : undefined;
    const img = image && bytes ? { data: bytes.toString("base64"), mime: mime as "image/jpeg" | "image/png" | "image/webp" } : undefined;
    if (!readable(text) && !((pdf || img) && aiEnabled()))
      throw new HttpError(422, image
        ? "Image CVs can be sent for expert review. For instant matching, upload a PDF or Word file, or paste your CV as text."
        : "We couldn't read enough text from that file. Try another format, or paste your CV as text.");
    let profile: Profile,
      ai = false;
    if (aiEnabled()) {
      try {
        profile = await aiProfile({ text: readable(text) ? text.slice(0, 60_000) : undefined, pdfBase64: readable(text) ? undefined : pdf, image: readable(text) ? undefined : img });
        ai = true;
      } catch (e) {
        console.warn("AI profile failed, using heuristics", e instanceof Error ? e.message : e);
        if (!readable(text)) throw new HttpError(422, "We couldn't read that file. Try another format, or paste your CV as text.");
        profile = heuristicProfile(text);
      }
    } else profile = heuristicProfile(text);
    if (!profile.targetTitles.length && profile.headline) profile.targetTitles = [profile.headline];
    const cvText = readable(text) ? text : [profile.summary, ...profile.experience.map((e) => `${e.title} — ${e.company} (${e.start}–${e.end})\n${e.bullets.join("\n")}`)].join("\n\n");
    await db`INSERT INTO hq_profiles(user_id,cv_text,cv_name,cv_file,cv_mime,doc,ai,updated)
      VALUES(${user.id},${cvText.slice(0, 100_000)},${name},decode(${bytes ? bytes.toString("hex") : null},'hex'),${mime},${JSON.stringify(profile)}::jsonb,${ai},${Date.now()})
      ON CONFLICT(user_id) DO UPDATE SET cv_text=EXCLUDED.cv_text,cv_name=EXCLUDED.cv_name,cv_file=EXCLUDED.cv_file,
        cv_mime=EXCLUDED.cv_mime,doc=EXCLUDED.doc,ai=EXCLUDED.ai,updated=EXCLUDED.updated`;
    await activity(db, user.id, "agent", "3sixty read your CV",
      `Hunting for ${profile.targetTitles.slice(0, 3).join(", ") || "your next role"}${profile.skills.length ? ` · ${profile.skills.length} skills on file` : ""}.`, "/jobs?view=profile");
    await ensureRoles(db);
    const result = trialState(user).active ? await runAgent(db, user, { rescore: true, maxLetters: 0 }) : null;
    return json({ profile, ai, result });
  }
  if (route === "profile") {
    active(user);
    const v = await body(req);
    const { profile } = await profileOf(db, user);
    const list = (x: unknown, n: number) =>
      Array.isArray(x) ? x.filter((s): s is string => typeof s === "string").map((s) => s.trim().slice(0, 80)).filter(Boolean).slice(0, n) : undefined;
    const next: Profile = {
      ...profile,
      targetTitles: list(v.targetTitles, 8) ?? profile.targetTitles,
      skills: list(v.skills, 40) ?? profile.skills,
      locations: list(v.locations, 8) ?? profile.locations,
      workMode: ["remote", "hybrid", "onsite", "any"].includes(v.workMode as string) ? (v.workMode as Profile["workMode"]) : profile.workMode,
      seniority: ["entry", "mid", "senior", "lead", "executive"].includes(v.seniority as string) ? (v.seniority as Profile["seniority"]) : profile.seniority,
    };
    await db`UPDATE hq_profiles SET doc=${JSON.stringify(next)}::jsonb,updated=${Date.now()} WHERE user_id=${user.id}`;
    // Re-score everything against the new preferences, then clear out matches that no longer fit.
    await db`DELETE FROM hq_matches WHERE user_id=${user.id} AND delivered IS NULL`;
    const result = trialState(user).active ? await runAgent(db, user, { rescore: true, maxLetters: 0 }) : null;
    return json({ profile: next, result });
  }
  if (route === "agent/run") {
    active(user);
    await ensureRoles(db);
    const result = await runAgent(db, user, { maxLetters: 3 });
    if (!result.delivered && !result.applied && !result.prepared)
      await activity(db, user.id, "scan", "3sixty scanned the market", "No new roles beyond what you already have. Next sweep runs automatically.", "");
    return json(result);
  }
  if (route === "settings") {
    const v = await body(req);
    const bool = (x: unknown, d: boolean) => (typeof x === "boolean" ? x : d);
    const int = (x: unknown, d: number, lo: number, hi: number) => (Number.isInteger(x) ? Math.min(hi, Math.max(lo, x as number)) : d);
    const autopilot = bool(v.autopilot, user.autopilot);
    await db`UPDATE hq_users SET autopilot=${autopilot},
      autopilot_min=${int(v.autopilot_min, user.autopilot_min, 60, 98)}, daily_cap=${int(v.daily_cap, user.daily_cap, 1, 25)},
      email_apply=${bool(v.email_apply, user.email_apply)}, digest=${bool(v.digest, user.digest)},
      name=${typeof v.name === "string" && v.name.trim() ? v.name.trim().slice(0, 80) : user.name} WHERE id=${user.id}`;
    if (autopilot && !user.autopilot)
      await activity(db, user.id, "agent", "Autopilot is on", "3sixty will prepare tailored applications for your strongest matches every day.", "/jobs?view=agent");
    return json({ ok: true });
  }
  if (route === "match") {
    active(user);
    const v = await body(req);
    const status = str(v.status, 20);
    if (!["new", "saved", "dismissed"].includes(status)) throw new HttpError(400, "Invalid status");
    await db`UPDATE hq_matches SET status=${status} WHERE user_id=${user.id} AND role_id=${str(v.role_id, 400, 1)}`;
    return json({ ok: true });
  }
  if (route === "apply") {
    active(user);
    const v = await body(req);
    const role = await roleById(db, str(v.role_id, 400, 1));
    const { profile, cv } = await profileOf(db, user);
    return json(await apply(db, user, profile, cv, role, false));
  }
  if (route === "application") {
    const v = await body(req);
    const status = str(v.status, 20);
    if (!["prepared", "sent", "submitted", "interview", "offer", "rejected"].includes(status)) throw new HttpError(400, "Invalid status");
    const [a] = await db`UPDATE hq_applications SET status=${status},updated=${Date.now()} WHERE id=${str(v.id, 64, 1)} AND user_id=${user.id} RETURNING title,company`;
    if (a && status === "interview") {
      await activity(db, user.id, "system", `Interview stage · ${a.company}`, `Nice work. Generate a tailored CV for ${a.title} to prep from.`, "/jobs?view=resumes");
      const [app] = await db`SELECT role_id FROM hq_applications WHERE id=${str(v.id, 64, 1)}`;
      if (app) await requestPrep(db, user, app.role_id, a.title, a.company);
    }
    if (a && status === "offer") await activity(db, user.id, "system", `Offer from ${a.company} 🎉`, `Congratulations on the ${a.title} offer.`, "/jobs?view=applications");
    return json({ ok: true });
  }
  if (route === "resume") {
    active(user);
    const v = await body(req);
    const roleId = typeof v.role_id === "string" && v.role_id ? v.role_id : null;
    const role = roleId ? await roleById(db, roleId) : null;
    const { profile, cv } = await profileOf(db, user);
    let doc, ai = false;
    if (aiEnabled())
      try {
        doc = await aiResume(profile, cv, role);
        ai = true;
      } catch (e) {
        console.warn("AI resume failed", e instanceof Error ? e.message : e);
      }
    doc ??= templateResume(profile, role);
    const id = crypto.randomUUID(),
      title = role ? `${role.title} · ${role.company}` : `${profile.targetTitles[0] || "Master"} CV`;
    await db`INSERT INTO hq_resumes(id,user_id,title,role_id,doc,ai,created) VALUES(${id},${user.id},${title},${roleId},${JSON.stringify(doc)}::jsonb,${ai},${Date.now()})`;
    await activity(db, user.id, "resume", ai ? "Your 3sixty CV is ready" : "Your CV draft is ready", title, "/jobs?view=resumes&id=" + id);
    return json({ id, doc, ai });
  }
  if (route === "service") {
    active(user);
    const v = await body(req);
    const label = str(v.label, 80, 2);
    const keywords = (Array.isArray(v.keywords) ? v.keywords : [])
      .filter((k): k is string => typeof k === "string").map((k) => k.trim().slice(0, 40)).filter((k) => k.length >= 3).slice(0, 6);
    if (!keywords.length) throw new HttpError(400, "Add at least one keyword");
    const [{ n }] = await db`SELECT COUNT(*) AS n FROM hq_services WHERE user_id=${user.id}`;
    const max = trialState(user).limits.services;
    if (n >= max) throw new HttpError(402, `Your plan watches up to ${max} service${max > 1 ? "s" : ""}. Upgrade to add more.`);
    await db`INSERT INTO hq_services(id,user_id,label,keywords,created) VALUES(${crypto.randomUUID()},${user.id},${label},${JSON.stringify(keywords)}::jsonb,${Date.now()})`;
    const scan = await scanSignals(db, user.id);
    return json({ ok: true, found: scan.found });
  }
  if (route === "service/delete") {
    const v = await body(req);
    const id = str(v.id, 64, 1);
    await db.transaction([
      db`DELETE FROM hq_signals WHERE user_id=${user.id} AND service_id=${id}`,
      db`DELETE FROM hq_services WHERE user_id=${user.id} AND id=${id}`,
    ]);
    return json({ ok: true });
  }
  if (route === "signals/scan") {
    active(user);
    return json(await scanSignals(db, user.id));
  }
  if (route === "signal") {
    const v = await body(req);
    const status = str(v.status, 20);
    if (!["new", "contacted", "dismissed"].includes(status)) throw new HttpError(400, "Invalid status");
    await db`UPDATE hq_signals SET status=${status} WHERE id=${str(v.id, 64, 1)} AND user_id=${user.id}`;
    return json({ ok: true });
  }
  if (route === "activity/read") {
    await db`UPDATE hq_activity SET read=true WHERE user_id=${user.id} AND NOT read`;
    return json({ ok: true });
  }
  if (route === "billing/pay") {
    const v = await body(req);
    return json(await startCheckout(db, user, str(v.tier, 20, 1), url.origin));
  }
  if (route === "billing/proof") {
    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "Invalid upload");
    await saveTransferProof(db, user.id, form);
    return json({ ok: true });
  }
  if (route === "admin/payment/confirm") {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    const v = await body(req);
    return json(await confirmPayment(db, user, str(v.id, 64, 1), str(v.reference ?? "", 200)));
  }
  if (route === "admin/payment/reject") {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    const v = await body(req);
    await rejectPayment(db, user, str(v.id, 64, 1), typeof v.note === "string" ? v.note.trim().slice(0, 300) : "");
    return json({ ok: true });
  }
  if (route === "review") {
    active(user);
    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "Invalid request");
    const field = (k: string, max: number) => (typeof form.get(k) === "string" ? String(form.get(k)).trim().slice(0, max) : "");
    const file = form.get("file");
    const got = file instanceof File && file.size ? await intake(file) : null;
    const kind = (["cv", "tailor", "linkedin", "call"].includes(field("kind", 10)) ? field("kind", 10) : "cv") as Kind;
    let target = field("target_role", 120);
    const roleId = field("role_id", 400) || null;
    if (kind === "tailor") {
      const [role] = roleId ? await db`SELECT title,company FROM hq_roles WHERE id=${roleId}` : [];
      if (!role) throw new HttpError(400, "Pick the job you want your CV tailored for.");
      target = `${role.title} at ${role.company}`;
    }
    const id = await submitReview(db, user, got, target, field("notes", 2000), { kind, roleId, link: field("link", 300) || null });
    return json({ id });
  }
  if (route === "review/cancel") {
    const v = await body(req);
    await cancelReview(db, user, str(v.id, 64, 1));
    return json({ ok: true });
  }
  if (route === "admin/review/claim") {
    if (!isReviewer(user)) throw new HttpError(403, "Reviewers only");
    const v = await body(req);
    await claim(db, user, str(v.id, 64, 1));
    return json({ ok: true });
  }
  if (route === "jobs/check") {
    active(user);
    const v = await body(req);
    const roleId = str(v.role_id, 400, 1);
    const [role] = (await db`SELECT * FROM hq_roles WHERE id=${roleId}`) as Role[];
    if (!role) throw new HttpError(404, "That role is no longer available");
    const [p] = await db`SELECT doc,cv_text,cv_name,cv_mime,encode(cv_file,'base64') AS b64 FROM hq_profiles WHERE user_id=${user.id}`;
    if (!p) throw new HttpError(409, "Upload your CV first.");
    // Word files: look for the layouts that ATS parsers commonly drop.
    let docx: { tables: number; textBoxes: number; headerContact: boolean; images: number } | undefined;
    if (p.b64 && /word|docx/.test(p.cv_mime || "")) {
      const buf = Buffer.from(p.b64, "base64");
      const xml = unzipEntry(buf, "word/document.xml")?.toString("utf8") ?? "";
      const entries = zipEntries(new Uint8Array(buf)) ?? [];
      const headers = entries.filter((e) => /^word\/header\d*\.xml$/.test(e.name)).map((e) => unzipEntry(buf, e.name)?.toString("utf8") ?? "").join(" ").replace(/<[^>]+>/g, " ");
      docx = { tables: (xml.match(/<w:tbl>/g) || []).length, textBoxes: (xml.match(/<w:txbxContent>/g) || []).length, headerContact: /@|\+?\d[\d\s().-]{7,}\d/.test(headers), images: entries.filter((e) => e.name.startsWith("word/media/")).length };
    }
    const posting = await fullPosting(role);
    const result = checkCv({ text: p.cv_text, name: p.cv_name, mime: p.cv_mime || "", docx }, p.doc, posting, role.title);
    const [prev] = await db`SELECT score,at FROM hq_cv_checks WHERE user_id=${user.id} AND role_id=${roleId} ORDER BY at DESC LIMIT 1`;
    await db`INSERT INTO hq_cv_checks(id,user_id,role_id,at,score,result) VALUES(${crypto.randomUUID()},${user.id},${roleId},${result.at},${result.score},${JSON.stringify(result)}::jsonb)`;
    return json({ result, previous: prev ? { score: prev.score, at: prev.at } : null });
  }
  if (route === "cover-letter") {
    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "Send the cover letter as a file or text");
    const file = form.get("file");
    let text = typeof form.get("text") === "string" ? String(form.get("text")).trim() : "", name = "Pasted cover letter";
    if (file instanceof File && file.size) {
      const got = await intake(file, typeof form.get("clientText") === "string" ? String(form.get("clientText")) : "");
      text = got.text.trim();
      name = got.name;
    }
    if (form.get("clear") === "1") text = "";
    else if (text.length < 120) throw new HttpError(422, "That cover letter looks too short. Paste or upload the full letter.");
    if (text.length > 20_000) throw new HttpError(413, "That's longer than a cover letter. Keep it to a page or two.");
    const [p] = await db`UPDATE hq_profiles SET cover_letter=${text},cover_name=${text ? name : null} WHERE user_id=${user.id} RETURNING user_id`;
    if (!p) throw new HttpError(409, "Upload your CV first, then your cover letter.");
    if (text) await activity(db, user.id, "agent", "Cover letter saved: you're application-ready",
      "3sixty adapts it for every role you apply to. Your daily roles stay checked as hiring right now, with 100% fits first.", "/jobs?view=matches");
    return json({ ok: true, ready: await applicationReady(db, user.id) });
  }
  if (route === "gigs/search") {
    const v = await body(req);
    const q = typeof v.q === "string" ? v.q.trim().slice(0, 300) : "";
    const hours = typeof v.hours === "number" ? v.hours : 12;
    let terms = termsFrom(q);
    if (v.cv === true) {
      const [g] = await db`SELECT mode,doc FROM hq_gig_profiles WHERE user_id=${user.id}`;
      const [p] = await db`SELECT doc FROM hq_profiles WHERE user_id=${user.id}`;
      const d: Profile | null = g?.mode === "own" && g?.doc ? g.doc : p?.doc ?? null;
      if (!d) throw new HttpError(409, "Add a CV first, or type what you're looking for.");
      terms = [...new Set([...terms, ...(d.targetTitles ?? []).slice(0, 3), ...(d.skills ?? []).slice(0, 5)].map((t) => t.toLowerCase().trim()).filter((t) => t.length > 1))].slice(0, 10);
    }
    if (!terms.length) throw new HttpError(400, "Type what you're looking for, e.g. logo design, Webflow site, React contract.");
    await db`INSERT INTO hq_gig_profiles(user_id,saved_query,updated) VALUES(${user.id},${q},${Date.now()})
      ON CONFLICT (user_id) DO UPDATE SET saved_query=EXCLUDED.saved_query`;
    const result = await searchGigs(db, terms, hours);
    return json({ ...result, elsewhere: elsewhere(q || terms.slice(0, 2).join(" ")) });
  }
  if (route === "gigs/mode") {
    const v = await body(req);
    const mode = v.mode === "own" ? "own" : "jobs";
    await db`INSERT INTO hq_gig_profiles(user_id,mode,updated) VALUES(${user.id},${mode},${Date.now()})
      ON CONFLICT (user_id) DO UPDATE SET mode=EXCLUDED.mode`;
    return json({ mode });
  }
  if (route === "gigs/cv") {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof File) || !file.size) throw new HttpError(400, "Attach your CV");
    const got = await intake(file, typeof form.get("clientText") === "string" ? String(form.get("clientText")) : "");
    if (!readable(got.text)) throw new HttpError(422, "We couldn't read enough text from that file. Try a PDF or Word file.");
    const profile = heuristicProfile(got.text);
    if (!profile.targetTitles.length && profile.headline) profile.targetTitles = [profile.headline];
    await db`INSERT INTO hq_gig_profiles(user_id,mode,cv_name,cv_text,doc,updated)
      VALUES(${user.id},'own',${got.name},${got.text.slice(0, 100_000)},${JSON.stringify(profile)}::jsonb,${Date.now()})
      ON CONFLICT (user_id) DO UPDATE SET mode='own',cv_name=EXCLUDED.cv_name,cv_text=EXCLUDED.cv_text,doc=EXCLUDED.doc,updated=EXCLUDED.updated`;
    return json({ ok: true, titles: profile.targetTitles.slice(0, 4), skills: profile.skills.slice(0, 12) });
  }
  if (route === "admin/studio/save" || route === "admin/studio/deliver" || route === "admin/studio/export") {
    if (!isReviewer(user)) throw new HttpError(403, "Reviewers only");
    const v = await body(req);
    const id = typeof v.id === "string" ? v.id.slice(0, 64) : "";
    const draft = { doc: v.doc, settings: v.settings, keywords: v.keywords };
    if (route === "admin/studio/save")
      return json(await saveDraft(db, user, id, draft, typeof v.label === "string" && v.label.trim() ? v.label.trim().slice(0, 80) : null));
    if (route === "admin/studio/export") {
      const f = await renderCv(draft, v.format === "docx" ? "docx" : "pdf", "CV");
      return download(f.bytes, f.name, f.mime);
    }
    return json(await deliverStudio(db, user, id, draft, typeof v.note === "string" ? v.note.trim().slice(0, 2000) : ""));
  }
  if (route === "admin/review/note") {
    if (!isReviewer(user)) throw new HttpError(403, "Reviewers only");
    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "Invalid request");
    const file = form.get("file");
    const got = file instanceof File && file.size ? await intake(file) : null;
    const id = typeof form.get("id") === "string" ? String(form.get("id")) : "";
    const note = typeof form.get("note") === "string" ? String(form.get("note")).trim().slice(0, 6000) : "";
    return json(await deliverNote(db, user, id, note, got));
  }
  if (route === "admin/review/deliver") {
    if (!isReviewer(user)) throw new HttpError(403, "Reviewers only");
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof File) || !file.size) throw new HttpError(400, "Attach the finished CV");
    const id = typeof form.get("id") === "string" ? String(form.get("id")) : "";
    const note = typeof form.get("note") === "string" ? String(form.get("note")).trim().slice(0, 2000) : "";
    return json(await deliver(db, user, id, await intake(file), note));
  }
  if (route === "admin/discover") {
    if (!isAdmin(user)) throw new HttpError(403, "Admins only");
    return json(await discover(db, { budgetMs: 240_000, force: true }));
  }
  throw new HttpError(404, "Unknown endpoint");
}

// Routes that stay open during a lockdown, so admins can sign in and lift it.
const LOCKDOWN_OPEN = new Set(["me", "auth/login", "auth/logout", "auth/verify"]);
async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }, fn: typeof GETroute) {
  const db = getDatabase();
  const ip = clientIp(req);
  const path = (await ctx.params).path;
  const route = path.join("/");
  try {
    if (await isBanned(db, ip)) return json({ error: "Access from your network is temporarily blocked." }, 403);
    // Size limits before anything reads the body: files up to 8 MB, everything else 1 MB.
    if (req.method === "POST") {
      const len = Number(req.headers.get("content-length") || 0);
      const max = /multipart\/form-data/.test(req.headers.get("content-type") || "") ? 8 * 1024 * 1024 : 1024 * 1024;
      if (len > max) { await logEvent(db, ip, null, "too_large", `${route}: ${len} bytes`); return json({ error: "That request is too large." }, 413); }
    }
    const lock = await lockdown(db);
    if (lock.on && !LOCKDOWN_OPEN.has(route) && !route.startsWith("admin/")) {
      return json({ error: "3sixty is temporarily paused for maintenance. Please check back shortly." }, 503);
    }
    return await fn(req, path, db);
  } catch (e) {
    if (e instanceof HttpError || e instanceof IntakeError || e instanceof ReviewError || e instanceof PaymentError) {
      if (e.status === 403 && route.startsWith("admin")) await logEvent(db, ip, null, "forbidden", route);
      if (e instanceof PaymentError && e.status >= 500) await reportProblem(db, "payment", e, await whoami(db));
      return json({ error: e.message }, e.status);
    }
    console.error("3sixty API error", e);
    await reportProblem(db, "app", `${route}: ${e instanceof Error ? e.message : e}`, await whoami(db));
    return json({ error: "Something went wrong on our side. Please try again." }, 500);
  }
}
export const GET = (req: Request, ctx: { params: Promise<{ path: string[] }> }) => handle(req, ctx, GETroute);
export const POST = (req: Request, ctx: { params: Promise<{ path: string[] }> }) => handle(req, ctx, POSTroute);
