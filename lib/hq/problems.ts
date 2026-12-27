import type { Database } from "@/db/postgres";
import { mailEnabled, sendMail } from "./mail";

// Things that went wrong for a customer, shown in /admin until someone marks them fixed.
// Kept in hq_security_events as "area|message" and left out of the security views.
export type ProblemArea = "payment" | "matching" | "app";
const MIN = 60_000;

/** Record a problem. Never throws: reporting must not break the request it reports on. */
export async function reportProblem(db: Database, area: ProblemArea, error: unknown, userId: string | null = null) {
  try {
    const now = Date.now();
    const detail = `${area}|${error instanceof Error ? error.message : String(error)}`.slice(0, 300);
    const [seen] = await db`SELECT
      COUNT(*) FILTER (WHERE detail=${detail} AND user_id IS NOT DISTINCT FROM ${userId}::text AND at>${now - 5 * MIN}) AS same,
      COUNT(*) FILTER (WHERE detail LIKE 'payment|%') AS payments
      FROM hq_security_events WHERE kind='problem' AND at>${now - 60 * MIN}`;
    if (Number(seen.same)) return;
    await db`INSERT INTO hq_security_events(id,at,ip,user_id,kind,detail) VALUES(${crypto.randomUUID()},${now},'',${userId},'problem',${detail})`;
    // Money problems can't wait for someone to open the dashboard. At most one email an hour.
    if (area !== "payment" || Number(seen.payments) || !mailEnabled()) return;
    const [u] = userId ? await db`SELECT name,email FROM hq_users WHERE id=${userId}` : [];
    for (const to of (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean))
      await sendMail({ to, subject: "3sixty: a payment needs attention", text: `${u ? `Customer: ${u.name} (${u.email})\n` : ""}${detail.slice(8)}\n\nOpen /admin → Problems.` }).catch(() => {});
  } catch (e) {
    console.error("problem not recorded", e);
  }
}

export const listProblems = (db: Database, userId: string | null = null) =>
  db`SELECT split_part(e.detail,'|',1) AS area,substr(e.detail,strpos(e.detail,'|')+1) AS message,e.detail,e.user_id,
      u.name,u.email,COUNT(*) AS n,MIN(e.at) AS first,MAX(e.at) AS last
    FROM hq_security_events e LEFT JOIN hq_users u ON u.id=e.user_id
    WHERE e.kind='problem' AND e.at>${Date.now() - 30 * 24 * 60 * MIN} AND (${userId}::text IS NULL OR e.user_id=${userId}::text)
    GROUP BY e.detail,e.user_id,u.name,u.email ORDER BY (e.detail LIKE 'payment|%') DESC,last DESC LIMIT 100`;

export const resolveProblem = (db: Database, detail: string, userId: string | null) =>
  db`UPDATE hq_security_events SET kind='problem_fixed' WHERE kind='problem' AND detail=${detail} AND user_id IS NOT DISTINCT FROM ${userId}::text`;
