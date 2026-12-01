import type { Database } from "@/db/postgres";
import { activity } from "./agent";
import { isAdmin, trialState } from "./auth";
import type { Intake } from "./cv-intake";
import { docText, normalize, safeFileName, settingsOf } from "./cv-doc";
import { cvDocx } from "./cv-docx";
import { cvPdf } from "./cv-pdf";
import { seedDoc, seedKeywords } from "./cv-seed";
import { docxText, pdfText, readable } from "./cv-text";
import { mailEnabled, sendMail } from "./mail";
import type { User } from "./types";

/** Turnaround shown before sign-up and to trial users. Paid plans use their own (48/24/12 hours). */
export const REVIEW_HOURS = 24;
const hour = 3_600_000;

export type Kind = "cv" | "tailor" | "linkedin" | "call" | "prep";
export const KINDS: Record<Kind, { label: string; done: string }> = {
  cv: { label: "Expert CV review", done: "Your expert-reviewed CV is ready" },
  tailor: { label: "CV tailored for a job", done: "Your tailored CV is ready" },
  linkedin: { label: "LinkedIn profile review", done: "Your LinkedIn review is ready" },
  call: { label: "1:1 career call", done: "Your career call is booked" },
  prep: { label: "Interview prep notes", done: "Your interview prep notes are ready" },
};
export type Review = {
  id: string;
  kind: Kind;
  role_id: string | null;
  link: string | null;
  status: "submitted" | "in_review" | "delivered" | "cancelled";
  target_role: string;
  notes: string;
  cv_name: string;
  submitted: number;
  due: number;
  started: number | null;
  delivered: number | null;
  reviewer: string | null;
  result_name: string | null;
  result_docx_name: string | null;
  reviewer_note: string;
};
const FIELDS = "id,kind,role_id,link,status,target_role,notes,cv_name,submitted,due,started,delivered,reviewer,result_name,result_docx_name,reviewer_note";

/** Admins review CVs, and so do people listed in REVIEWER_EMAILS (no desk access). */
export function isReviewer(user: User | null) {
  if (!user) return false;
  const list = (process.env.REVIEWER_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return isAdmin(user) || (user.email_verified > 0 && list.includes(user.email.toLowerCase()));
}
const reviewerEmails = () =>
  [...new Set([process.env.ADMIN_EMAILS, process.env.REVIEWER_EMAILS].join(",").split(",").map((e) => e.trim()).filter(Boolean))];

export class ReviewError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function listReviews(db: Database, user: User) {
  return (await db.query(`SELECT ${FIELDS} FROM hq_reviews WHERE user_id=$1 ORDER BY submitted DESC LIMIT 20`, [user.id])) as Review[];
}

/** How much of each benefit the user's plan allows per 30 days, and how much they've used. */
export async function benefits(db: Database, user: User) {
  const t = trialState(user);
  const rows = (await db`SELECT kind, COUNT(*) AS n FROM hq_reviews WHERE user_id=${user.id} AND status<>'cancelled'
    AND submitted>${Date.now() - 30 * 86_400_000} GROUP BY kind`) as { kind: Kind; n: number }[];
  const used = (k: Kind) => Number(rows.find((r) => r.kind === k)?.n ?? 0);
  const L = t.limits;
  const allow: Record<Kind, number> = {
    cv: t.plan === "trial" ? (await db`SELECT 1 FROM hq_reviews WHERE user_id=${user.id} AND kind='cv' AND status<>'cancelled'`).length ? 0 : 1 : L.reviewsPerMonth,
    tailor: L.tailorsPerMonth, linkedin: L.linkedinPerMonth, call: L.callsPerMonth, prep: L.interviewPrep ? 1000 : 0,
  };
  const hours: Record<Kind, number> = { cv: L.reviewHours, tailor: L.reviewHours, linkedin: L.reviewHours <= 12 ? 24 : 48, call: 72, prep: 24 };
  return { active: t.active, tier: t.tierName, rewrite: L.linkedinRewrite,
    items: (["cv", "tailor", "linkedin"] as const).map((k) => ({ kind: k, label: KINDS[k].label, used: used(k), allowed: allow[k], unlimited: allow[k] >= 1000 || (k === "cv" && L.reviewsPerMonth >= 1000), hours: hours[k] })) };
}

export async function submitReview(db: Database, user: User, file: Intake | null, targetRole: string, notes: string,
  opts: { kind?: Kind; roleId?: string | null; link?: string | null; auto?: boolean } = {}) {
  const kind: Kind = opts.kind ?? "cv";
  const t = trialState(user);
  if (!t.active) throw new ReviewError(402, "Your plan has ended. Renew to use expert services.");
  const b = await benefits(db, user);
  const item = b.items.find((i) => i.kind === kind);
  if (!item) throw new ReviewError(400, "This service is no longer offered.");
  if (item.allowed <= 0)
    throw new ReviewError(402, kind === "cv" ? "Your trial includes one expert review. Choose a plan for more." : `${KINDS[kind].label} isn’t included in ${t.tierName}. Upgrade to add it.`);
  if (!item.unlimited && item.used >= item.allowed)
    throw new ReviewError(402, `${t.tierName} includes ${item.allowed} ${KINDS[kind].label.toLowerCase()}${item.allowed > 1 ? "s" : ""} every 30 days, and you’ve used ${item.used}.`);
  const [open] = await db`SELECT 1 FROM hq_reviews WHERE user_id=${user.id} AND kind=${kind} AND status IN ('submitted','in_review')
    AND (${kind} NOT IN ('tailor','prep') OR role_id=${opts.roleId ?? ""})`;
  if (open) throw new ReviewError(409, `You already have a ${KINDS[kind].label.toLowerCase()} in progress${kind === "tailor" || kind === "prep" ? " for this job" : ""}. We'll notify you when it's back.`);
  if (kind === "linkedin" && !/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[^\s/]+\/?$/i.test(opts.link ?? ""))
    throw new ReviewError(400, "Add your LinkedIn profile link, e.g. https://www.linkedin.com/in/yourname");
  let cv = file ? { name: file.name, mime: file.mime, hex: file.bytes.toString("hex") } : null;
  if (!cv && kind !== "call" && kind !== "linkedin") {
    const [p] = await db`SELECT cv_name,cv_mime,encode(cv_file,'hex') AS hex FROM hq_profiles WHERE user_id=${user.id}`;
    if (!p?.hex && kind === "cv") throw new ReviewError(409, "Upload your CV first, or attach it here.");
    if (p?.hex) cv = { name: p.cv_name, mime: p.cv_mime, hex: p.hex };
  }
  const hours = item.hours;
  const now = Date.now(), id = crypto.randomUUID();
  await db`INSERT INTO hq_reviews(id,user_id,kind,role_id,link,target_role,notes,cv_name,cv_mime,cv_file,submitted,due)
    VALUES(${id},${user.id},${kind},${opts.roleId ?? null},${opts.link ?? null},${targetRole},${notes},${cv?.name ?? null},${cv?.mime ?? null},
      decode(${cv?.hex ?? null},'hex'),${now},${now + hours * hour})`;
  const promise = kind === "call" ? `3sixty will confirm a time for your call within ${hours} hours.` : `3sixty will deliver it within ${hours} hours.`;
  await activity(db, user.id, "resume", opts.auto ? `${KINDS[kind].label} requested for you` : `Request received: ${KINDS[kind].label}`,
    `${targetRole ? targetRole + ". " : ""}${promise}`, "/jobs?view=billing");
  if (mailEnabled())
    for (const to of reviewerEmails())
      await sendMail({
        to,
        subject: `New ${KINDS[kind].label.toLowerCase()} · due in ${hours}h · ${t.tierName} · ${user.name}`,
        text: `${user.name} (${user.email}) requested: ${KINDS[kind].label}.\nFor: ${targetRole || "not specified"}\n${opts.link ? "Link: " + opts.link + "\n" : ""}Notes: ${notes || "none"}\n\nOpen the admin queue: /admin?tab=reviews`,
      }).catch((e) => console.warn("Reviewer alert failed", e instanceof Error ? e.message : e));
  return id;
}

/** Full 360: interview prep notes are requested automatically when an application reaches interview. */
export async function requestPrep(db: Database, user: User, roleId: string, title: string, company: string) {
  if (!trialState(user).limits.interviewPrep) return null;
  return submitReview(db, user, null, `${title} at ${company}`, "Requested automatically when you reached the interview stage.", { kind: "prep", roleId, auto: true }).catch(() => null);
}

/** Deliver a written result (LinkedIn notes, call time, prep notes), optionally with a file. */
export async function deliverNote(db: Database, reviewer: User, id: string, note: string, file: Intake | null) {
  if (note.trim().length < 20) throw new ReviewError(400, "Write the notes for the customer (at least a few lines).");
  const now = Date.now();
  const rows = await db`UPDATE hq_reviews SET status='delivered',delivered=${now},reviewer=COALESCE(reviewer,${reviewer.email}),started=COALESCE(started,${now}),
      reviewer_note=${note}, result_name=${file?.name ?? null}, result_mime=${file?.mime ?? null}, result_file=decode(${file ? file.bytes.toString("hex") : null},'hex')
    WHERE id=${id} AND status IN ('submitted','in_review') RETURNING user_id,due,kind`;
  if (!rows.length) throw new ReviewError(409, "This request is already delivered or was cancelled.");
  const kind = rows[0].kind as Kind;
  const [u] = await db`SELECT name,email FROM hq_users WHERE id=${rows[0].user_id}`;
  await activity(db, rows[0].user_id, "resume", KINDS[kind].done, note.slice(0, 200), "/jobs?view=billing");
  if (mailEnabled() && u)
    await sendMail({ to: u.email, subject: KINDS[kind].done, text: `Hi ${u.name.split(" ")[0]},\n\n${note}\n\n— 3sixty`, ...(file ? { attachment: { filename: file.name, content: file.bytes } } : {}) })
      .catch((e) => console.warn("Delivery email failed", e instanceof Error ? e.message : e));
  return { late: now > rows[0].due };
}

export async function cancelReview(db: Database, user: User, id: string) {
  const rows = await db`UPDATE hq_reviews SET status='cancelled' WHERE id=${id} AND user_id=${user.id} AND status='submitted' RETURNING id`;
  if (!rows.length) throw new ReviewError(409, "This review has already started and can't be cancelled.");
}

export async function queue(db: Database) {
  return db.query(
    `SELECT r.${FIELDS.split(",").join(",r.")}, u.name AS user_name, u.email AS user_email,
       p.doc->>'headline' AS headline, p.doc->'targetTitles' AS target_titles, ro.title AS role_title, ro.company AS role_company, ro.url AS role_url,
       u.plan_tier, u.plan_until
     FROM hq_reviews r JOIN hq_users u ON u.id=r.user_id LEFT JOIN hq_profiles p ON p.user_id=r.user_id LEFT JOIN hq_roles ro ON ro.id=r.role_id
     WHERE r.status<>'cancelled' AND (r.status<>'delivered' OR r.delivered>$1)
     ORDER BY (r.status='delivered'), r.due LIMIT 200`,
    [Date.now() - 14 * 24 * hour],
  );
}

export async function claim(db: Database, reviewer: User, id: string) {
  const rows = await db`UPDATE hq_reviews SET status='in_review',started=${Date.now()},reviewer=${reviewer.email}
    WHERE id=${id} AND status='submitted' RETURNING user_id,kind`;
  if (!rows.length) throw new ReviewError(409, "Someone already picked this review up.");
  const k = KINDS[(rows[0].kind as Kind) ?? "cv"];
  await activity(db, rows[0].user_id, "resume", k === KINDS.cv ? "3sixty is working on your CV" : `3sixty is working on your ${k.label.toLowerCase()}`,
    "We'll notify you the moment it's ready.", "/jobs?view=billing");
}

type Files = { pdf: { name: string; mime: string; bytes: Buffer }; docx?: { name: string; bytes: Buffer } };

async function finish(db: Database, reviewer: User, id: string, files: Files, note: string) {
  const now = Date.now();
  const rows = await db`UPDATE hq_reviews SET status='delivered',delivered=${now},reviewer=COALESCE(reviewer,${reviewer.email}),
      started=COALESCE(started,${now}),result_name=${files.pdf.name},result_mime=${files.pdf.mime},result_file=decode(${files.pdf.bytes.toString("hex")},'hex'),
      result_docx=${files.docx ? files.docx.bytes.toString("hex") : null}::text::bytea, result_docx_name=${files.docx?.name ?? null},
      reviewer_note=${note}
    WHERE id=${id} AND status IN ('submitted','in_review') RETURNING user_id,due`;
  if (!rows.length) throw new ReviewError(409, "This review is already delivered or was cancelled.");
  if (files.docx) await db`UPDATE hq_reviews SET result_docx=decode(${files.docx.bytes.toString("hex")},'hex') WHERE id=${id}`;
  const [u] = await db`SELECT name,email FROM hq_users WHERE id=${rows[0].user_id}`;
  const [{ kind }] = await db`SELECT kind FROM hq_reviews WHERE id=${id}`;
  await activity(db, rows[0].user_id, "resume", KINDS[(kind as Kind) ?? "cv"].done, note ? `Reviewer’s note: ${note.slice(0, 200)}` : "Download it from the CV studio.", "/jobs?view=resumes");
  if (mailEnabled() && u)
    await sendMail({
      to: u.email,
      subject: "Your ATS-optimized CV is ready",
      text: `Hi ${u.name.split(" ")[0]},\n\nYour expert-reviewed CV is ready. Download it from your 3sixty CV studio.${note ? `\n\nFrom your reviewer:\n${note}` : ""}\n\n— 3sixty`,
      attachment: { filename: files.pdf.name, content: files.pdf.bytes },
    }).catch((e) => console.warn("Delivery email failed", e instanceof Error ? e.message : e));
  return { late: now > rows[0].due };
}

/** Deliver an uploaded file (PDF or DOCX) made outside the studio. */
export async function deliver(db: Database, reviewer: User, id: string, result: Intake, note: string) {
  if (result.kind !== "pdf" && result.kind !== "docx") throw new ReviewError(415, "Deliver the finished CV as PDF or DOCX.");
  return finish(db, reviewer, id, { pdf: { name: result.name, mime: result.mime, bytes: result.bytes } }, note);
}

// ── CV Studio ────────────────────────────────────────────────────────────────

/** Everything the studio needs to work on one review. Opening it claims the review. */
export async function studio(db: Database, reviewer: User, id: string) {
  const [r] = await db`SELECT r.id,r.user_id,r.status,r.target_role,r.notes,r.cv_name,r.cv_mime,r.submitted,r.due,r.started,r.delivered,r.reviewer,
      r.draft,r.draft_saved,r.reviewer_note,jsonb_array_length(r.versions) AS version_count,r.kind,r.link,
      ro.title AS job_title, ro.company AS job_company, ro.url AS job_url,
      encode(r.cv_file,'base64') AS cv, u.name AS user_name, u.email AS user_email, u.plan_tier, u.plan_until, p.doc AS profile, p.cv_text
    FROM hq_reviews r JOIN hq_users u ON u.id=r.user_id LEFT JOIN hq_profiles p ON p.user_id=r.user_id LEFT JOIN hq_roles ro ON ro.id=r.role_id WHERE r.id=${id}`;
  if (!r) throw new ReviewError(404, "Review not found");
  if (r.status === "submitted") await claim(db, reviewer, id).catch(() => {});
  const bytes = r.cv ? Buffer.from(r.cv, "base64") : null;
  let original = "";
  try {
    original = bytes ? (/pdf/.test(r.cv_mime) ? pdfText(bytes) : /word|docx/.test(r.cv_mime) ? docxText(bytes) : /text/.test(r.cv_mime) ? bytes.toString("utf8") : "") : "";
  } catch {}
  if (!readable(original)) original = r.cv_text || original;
  const versions = await db`SELECT v->>'at' AS at, v->>'by' AS by, v->>'label' AS label, (ord-1) AS i
    FROM hq_reviews, jsonb_array_elements(versions) WITH ORDINALITY AS t(v,ord) WHERE id=${id} ORDER BY ord DESC`;
  return {
    job: r.job_title ? { title: r.job_title, company: r.job_company, url: r.job_url } : null,
    kind: r.kind,
    review: { id: r.id, status: r.status === "submitted" ? "in_review" : r.status, target_role: r.target_role, notes: r.notes, cv_name: r.cv_name, cv_mime: r.cv_mime,
      submitted: r.submitted, due: r.due, delivered: r.delivered, reviewer: r.reviewer ?? reviewer.email, reviewer_note: r.reviewer_note, draft_saved: r.draft_saved },
    user: { id: r.user_id, name: r.user_name, email: r.user_email, plan_tier: r.plan_tier, plan_until: r.plan_until },
    profile: r.profile,
    original: original.slice(0, 60_000),
    draft: r.draft ?? { doc: seedDoc(r.profile, r.user_name, r.user_email), settings: settingsOf(null), keywords: seedKeywords(r.profile, r.job_title || r.target_role) },
    seeded: !r.draft,
    versions: (versions as unknown as { at: string; by: string; label: string; i: number }[]).map((v) => ({ at: Number(v.at), by: v.by, label: v.label, i: Number(v.i) })),
  };
}

const cleanDraft = (v: { doc?: unknown; settings?: unknown; keywords?: unknown }) => {
  const doc = v.doc && typeof v.doc === "object" && (v.doc as { type?: string }).type === "doc" ? v.doc : null;
  if (!doc) throw new ReviewError(400, "Invalid document");
  const json = JSON.stringify(doc);
  if (json.length > 400_000) throw new ReviewError(413, "This CV is too long to save.");
  const keywords = Array.isArray(v.keywords) ? v.keywords.filter((k): k is string => typeof k === "string").map((k) => k.trim().slice(0, 60)).filter(Boolean).slice(0, 60) : [];
  return { doc, settings: settingsOf(v.settings), keywords };
};

/** Autosave (and optionally snapshot a named version, keeping the last 25). */
export async function saveDraft(db: Database, reviewer: User, id: string, v: { doc?: unknown; settings?: unknown; keywords?: unknown }, label: string | null) {
  const draft = cleanDraft(v);
  const now = Date.now();
  const rows = label
    ? await db`UPDATE hq_reviews SET draft=${JSON.stringify(draft)}::jsonb, draft_saved=${now},
        versions=(SELECT COALESCE(jsonb_agg(x ORDER BY o), '[]'::jsonb) FROM (
          SELECT x, o FROM jsonb_array_elements(versions || jsonb_build_array(jsonb_build_object('at',${now}::bigint,'by',${reviewer.email}::text,'label',${label}::text,'draft',${JSON.stringify(draft)}::jsonb))) WITH ORDINALITY AS t(x,o)
          ORDER BY o DESC LIMIT 25) k)
      WHERE id=${id} AND status IN ('submitted','in_review') RETURNING draft_saved`
    : await db`UPDATE hq_reviews SET draft=${JSON.stringify(draft)}::jsonb, draft_saved=${now} WHERE id=${id} AND status IN ('submitted','in_review') RETURNING draft_saved`;
  if (!rows.length) throw new ReviewError(409, "This review is already delivered or was cancelled.");
  return { saved: now };
}

export async function version(db: Database, id: string, i: number) {
  const [r] = await db`SELECT versions->${i}::int->'draft' AS draft FROM hq_reviews WHERE id=${id}`;
  if (!r?.draft) throw new ReviewError(404, "Version not found");
  return r.draft;
}

/** Render the studio document to PDF or Word. */
export async function renderCv(v: { doc?: unknown; settings?: unknown }, format: "pdf" | "docx", title: string) {
  const blocks = normalize(cleanDraft(v).doc);
  if (!blocks.length) throw new ReviewError(400, "The CV is empty.");
  const settings = settingsOf(v.settings);
  const header = blocks.find((b) => b.k === "header");
  const name = header && header.k === "header" && header.name ? header.name : title;
  const bytes = format === "pdf" ? await cvPdf(blocks, settings, `${name} CV`) : await cvDocx(blocks, settings, `${name} CV`);
  return { bytes: Buffer.from(bytes), name: safeFileName(`${name} CV`, format), mime: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document", text: docText(blocks) };
}

/** Submit from the studio: renders PDF + Word and delivers both to the user. */
export async function deliverStudio(db: Database, reviewer: User, id: string, v: { doc?: unknown; settings?: unknown; keywords?: unknown }, note: string) {
  await saveDraft(db, reviewer, id, v, "Delivered version");
  const [r] = await db`SELECT u.name FROM hq_reviews r JOIN hq_users u ON u.id=r.user_id WHERE r.id=${id}`;
  const pdf = await renderCv(v, "pdf", r?.name ?? "CV");
  if (pdf.text.replace(/\s+/g, " ").trim().length < 200) throw new ReviewError(400, "The CV looks almost empty. Add the content before delivering.");
  const docx = await renderCv(v, "docx", r?.name ?? "CV");
  return finish(db, reviewer, id, { pdf: { name: pdf.name, mime: pdf.mime, bytes: pdf.bytes }, docx: { name: docx.name, bytes: docx.bytes } }, note);
}

/** A stored file for its owner or any reviewer. */
export async function reviewFile(db: Database, user: User, id: string, which: "cv" | "result" | "docx") {
  const [r] = await db`SELECT user_id,cv_name,cv_mime,encode(cv_file,'base64') AS cv,result_name,result_mime,encode(result_file,'base64') AS result,
      result_docx_name,encode(result_docx,'base64') AS docx
    FROM hq_reviews WHERE id=${id}`;
  if (!r || (r.user_id !== user.id && !isReviewer(user))) throw new ReviewError(404, "File not found");
  const b64 = which === "cv" ? r.cv : which === "docx" ? r.docx : r.result;
  if (!b64) throw new ReviewError(404, "File not found");
  if (which === "docx") return { bytes: Buffer.from(b64, "base64"), name: r.result_docx_name || "CV.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  return { bytes: Buffer.from(b64, "base64"), name: which === "cv" ? r.cv_name : r.result_name, mime: which === "cv" ? r.cv_mime : r.result_mime };
}
