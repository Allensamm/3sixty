import type { Database } from "@/db/postgres";
import { activity } from "./agent";
import { isAdmin, trialState } from "./auth";
import type { Intake } from "./cv-intake";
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
  reviewer_note: string;
};
const FIELDS = "id,status,target_role,notes,cv_name,submitted,due,started,delivered,reviewer,result_name,reviewer_note";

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

export async function deliver(db: Database, reviewer: User, id: string, result: Intake, note: string) {
  if (result.kind !== "pdf" && result.kind !== "docx") throw new ReviewError(415, "Deliver the finished CV as PDF or DOCX.");
  const now = Date.now();
  const rows = await db`UPDATE hq_reviews SET status='delivered',delivered=${now},reviewer=COALESCE(reviewer,${reviewer.email}),
      started=COALESCE(started,${now}),result_name=${result.name},result_mime=${result.mime},result_file=decode(${result.bytes.toString("hex")},'hex'),
      reviewer_note=${note}
    WHERE id=${id} AND status IN ('submitted','in_review') RETURNING user_id,due`;
  if (!rows.length) throw new ReviewError(409, "This review is already delivered or was cancelled.");
  const [u] = await db`SELECT name,email FROM hq_users WHERE id=${rows[0].user_id}`;
  await activity(db, rows[0].user_id, "resume", "Your expert-reviewed CV is ready", note ? `Reviewer’s note: ${note.slice(0, 200)}` : "Download it from the CV studio.", "/jobs?view=resumes");
  if (mailEnabled() && u)
    await sendMail({
      to: u.email,
      subject: "Your ATS-optimized CV is ready",
      text: `Hi ${u.name.split(" ")[0]},\n\nYour expert-reviewed CV is ready. Download it from your 3sixty CV studio.${note ? `\n\nFrom your reviewer:\n${note}` : ""}\n\n— 3sixty`,
      attachment: { filename: result.name, content: result.bytes },
    }).catch((e) => console.warn("Delivery email failed", e instanceof Error ? e.message : e));
  return { late: now > rows[0].due };
}

/** A stored file for its owner or any reviewer. */
export async function reviewFile(db: Database, user: User, id: string, which: "cv" | "result") {
  const [r] = await db`SELECT user_id,cv_name,cv_mime,encode(cv_file,'base64') AS cv,result_name,result_mime,encode(result_file,'base64') AS result
    FROM hq_reviews WHERE id=${id}`;
  if (!r || (r.user_id !== user.id && !isReviewer(user))) throw new ReviewError(404, "File not found");
  const b64 = which === "cv" ? r.cv : r.result;
  if (!b64) throw new ReviewError(404, "File not found");
  return { bytes: Buffer.from(b64, "base64"), name: which === "cv" ? r.cv_name : r.result_name, mime: which === "cv" ? r.cv_mime : r.result_mime };
}
