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

export type Review = {
  id: string;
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
const FIELDS = "id,status,target_role,notes,cv_name,submitted,due,started,delivered,reviewer,result_name,result_docx_name,reviewer_note";

/** Admins review CVs, and so do people listed in REVIEWER_EMAILS (no desk access). */
export function isReviewer(user: User | null) {
  if (!user) return false;
  const list = (process.env.REVIEWER_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return isAdmin(user) || list.includes(user.email.toLowerCase());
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

export async function submitReview(db: Database, user: User, file: Intake | null, targetRole: string, notes: string) {
  const t = trialState(user);
  if (!t.active) throw new ReviewError(402, "Your free trial has ended. Upgrade to get expert reviews.");
  const [open] = await db`SELECT 1 FROM hq_reviews WHERE user_id=${user.id} AND status IN ('submitted','in_review')`;
  if (open) throw new ReviewError(409, "You already have a review in progress. We'll notify you when it's back.");
  if (t.plan === "trial") {
    const [used] = await db`SELECT 1 FROM hq_reviews WHERE user_id=${user.id} AND status<>'cancelled'`;
    if (used) throw new ReviewError(402, "Your trial includes one expert review. Choose a plan for more.");
  } else {
    const [{ n }] = await db`SELECT COUNT(*) AS n FROM hq_reviews WHERE user_id=${user.id} AND status<>'cancelled' AND submitted>${Date.now() - 30 * 86_400_000}`;
    if (n >= t.limits.reviewsPerMonth)
      throw new ReviewError(402, `${t.tierName} includes ${t.limits.reviewsPerMonth} expert review${t.limits.reviewsPerMonth > 1 ? "s" : ""} every 30 days. Upgrade for more.`);
  }
  const hours = t.limits.reviewHours;
  let cv = file ? { name: file.name, mime: file.mime, hex: file.bytes.toString("hex") } : null;
  if (!cv) {
    const [p] = await db`SELECT cv_name,cv_mime,encode(cv_file,'hex') AS hex FROM hq_profiles WHERE user_id=${user.id}`;
    if (!p?.hex) throw new ReviewError(409, "Upload your CV first, or attach it here.");
    cv = { name: p.cv_name, mime: p.cv_mime, hex: p.hex };
  }
  const now = Date.now(),
    id = crypto.randomUUID();
  await db`INSERT INTO hq_reviews(id,user_id,target_role,notes,cv_name,cv_mime,cv_file,submitted,due)
    VALUES(${id},${user.id},${targetRole},${notes},${cv.name},${cv.mime},decode(${cv.hex},'hex'),${now},${now + hours * hour})`;
  await activity(db, user.id, "resume", "Your CV is with our expert reviewers",
    `A recruiter will return an ATS-optimized CV within ${hours} hours${targetRole ? ` for ${targetRole} roles` : ""}.`, "/jobs?view=resumes");
  if (mailEnabled())
    for (const to of reviewerEmails())
      await sendMail({
        to,
        subject: `New CV review · due in ${hours}h · ${t.tierName} · ${user.name}`,
        text: `${user.name} (${user.email}) submitted a CV for expert review.\nTarget: ${targetRole || "not specified"}\nNotes: ${notes || "none"}\n\nOpen the review queue: /jobs?view=queue`,
      }).catch((e) => console.warn("Reviewer alert failed", e instanceof Error ? e.message : e));
  return id;
}

export async function cancelReview(db: Database, user: User, id: string) {
  const rows = await db`UPDATE hq_reviews SET status='cancelled' WHERE id=${id} AND user_id=${user.id} AND status='submitted' RETURNING id`;
  if (!rows.length) throw new ReviewError(409, "This review has already started and can't be cancelled.");
}

export async function queue(db: Database) {
  return db.query(
    `SELECT r.${FIELDS.split(",").join(",r.")}, u.name AS user_name, u.email AS user_email,
       p.doc->>'headline' AS headline, p.doc->'targetTitles' AS target_titles
     FROM hq_reviews r JOIN hq_users u ON u.id=r.user_id LEFT JOIN hq_profiles p ON p.user_id=r.user_id
     WHERE r.status<>'cancelled' AND (r.status<>'delivered' OR r.delivered>$1)
     ORDER BY (r.status='delivered'), r.due LIMIT 200`,
    [Date.now() - 14 * 24 * hour],
  );
}

export async function claim(db: Database, reviewer: User, id: string) {
  const rows = await db`UPDATE hq_reviews SET status='in_review',started=${Date.now()},reviewer=${reviewer.email}
    WHERE id=${id} AND status='submitted' RETURNING user_id`;
  if (!rows.length) throw new ReviewError(409, "Someone already picked this review up.");
  await activity(db, rows[0].user_id, "resume", "A recruiter is reviewing your CV now", "We'll notify you the moment your optimized CV is ready.", "/jobs?view=resumes");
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
  await activity(db, rows[0].user_id, "resume", "Your expert-reviewed CV is ready", note ? `Reviewer’s note: ${note.slice(0, 200)}` : "Download it from the CV studio.", "/jobs?view=resumes");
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
      r.draft,r.draft_saved,r.reviewer_note,jsonb_array_length(r.versions) AS version_count,
      encode(r.cv_file,'base64') AS cv, u.name AS user_name, u.email AS user_email, u.plan_tier, u.plan_until, p.doc AS profile, p.cv_text
    FROM hq_reviews r JOIN hq_users u ON u.id=r.user_id LEFT JOIN hq_profiles p ON p.user_id=r.user_id WHERE r.id=${id}`;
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
    review: { id: r.id, status: r.status === "submitted" ? "in_review" : r.status, target_role: r.target_role, notes: r.notes, cv_name: r.cv_name, cv_mime: r.cv_mime,
      submitted: r.submitted, due: r.due, delivered: r.delivered, reviewer: r.reviewer ?? reviewer.email, reviewer_note: r.reviewer_note, draft_saved: r.draft_saved },
    user: { id: r.user_id, name: r.user_name, email: r.user_email, plan_tier: r.plan_tier, plan_until: r.plan_until },
    profile: r.profile,
    original: original.slice(0, 60_000),
    draft: r.draft ?? { doc: seedDoc(r.profile, r.user_name, r.user_email), settings: settingsOf(null), keywords: seedKeywords(r.profile, r.target_role) },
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
