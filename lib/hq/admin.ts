import type { Database } from "@/db/postgres";
import { TIERS } from "./plans";

// Read-only queries behind the admin CRM at /admin.
const day = 86_400_000;

export async function overview(db: Database) {
  const now = Date.now();
  const [c] = await db`SELECT
    (SELECT COUNT(*) FROM hq_users) AS users,
    (SELECT COUNT(*) FROM hq_users WHERE created>${now - 7 * day}) AS new_7d,
    (SELECT COUNT(*) FROM hq_users WHERE created>${now - day}) AS new_24h,
    (SELECT COUNT(*) FROM hq_users WHERE last_seen>${now - day}) AS active_24h,
    (SELECT COUNT(*) FROM hq_users WHERE last_seen>${now - 7 * day}) AS active_7d,
    (SELECT COUNT(*) FROM hq_logins WHERE at>${now - day}) AS logins_24h,
    (SELECT COUNT(*) FROM hq_users WHERE plan_until>${now}) AS paid,
    (SELECT COUNT(*) FROM hq_users WHERE plan_until<=${now} AND trial_ends>${now}) AS trials,
    (SELECT COUNT(*) FROM hq_profiles) AS with_cv,
    (SELECT COALESCE(SUM(amount),0) FROM hq_payments WHERE status='confirmed' AND decided>${now - 30 * day}) AS revenue_30d,
    (SELECT COUNT(*) FROM hq_reviews WHERE status IN ('submitted','in_review')) AS reviews_open,
    (SELECT COUNT(*) FROM hq_reviews WHERE status IN ('submitted','in_review') AND due<${now}) AS reviews_overdue,
    (SELECT COUNT(*) FROM hq_reviews WHERE status='delivered' AND delivered>${now - 30 * day}) AS reviews_done_30d,
    (SELECT COUNT(*) FROM hq_applications) AS applications,
    (SELECT COUNT(*) FROM hq_matches WHERE delivered IS NOT NULL) AS matches`;
  const tiers = await db`SELECT CASE WHEN plan_tier='executive' THEN 'headhunter' ELSE plan_tier END AS plan_tier, COUNT(*) AS n FROM hq_users WHERE plan_until>${now} GROUP BY 1`;
  const mrr = (tiers as unknown as { plan_tier: string; n: number }[]).reduce((a, t) => a + (TIERS.find((x) => x.id === t.plan_tier)?.price ?? 0) * Number(t.n), 0);
  // Daily sign-ups and sign-ins, last 14 days (UTC days).
  const start = now - 14 * day;
  const signups = await db`SELECT floor(created/${day}) AS d, COUNT(*) AS n FROM hq_users WHERE created>${start} GROUP BY 1`;
  const logins = await db`SELECT floor(at/${day}) AS d, COUNT(DISTINCT user_id) AS n FROM hq_logins WHERE at>${start} GROUP BY 1`;
  const series = Array.from({ length: 14 }, (_, i) => {
    const d = Math.floor(now / day) - 13 + i;
    return {
      day: d * day,
      signups: Number((signups as unknown as { d: number; n: number }[]).find((r) => Number(r.d) === d)?.n ?? 0),
      active: Number((logins as unknown as { d: number; n: number }[]).find((r) => Number(r.d) === d)?.n ?? 0),
    };
  });
  return { counts: c, mrr, tiers, series };
}

export async function users(db: Database, q: string, filter: string, page: number) {
  const now = Date.now();
  const like = `%${q.replace(/[%_\\]/g, (m) => "\\" + m)}%`;
  const f = ["paid", "trial", "expired", "active", "nocv", "reviews"].includes(filter) ? filter : "all";
  return db`SELECT u.id,u.name,u.email,u.created,u.last_seen,u.last_login,u.logins,u.plan_tier,u.plan_until,u.trial_ends,u.autopilot,
      p.cv_name, p.doc->>'headline' AS headline, p.doc->>'location' AS location,
      (SELECT COUNT(*) FROM hq_matches m WHERE m.user_id=u.id AND m.delivered IS NOT NULL) AS matches,
      (SELECT COUNT(*) FROM hq_applications a WHERE a.user_id=u.id) AS applications,
      (SELECT COUNT(*) FROM hq_reviews r WHERE r.user_id=u.id AND r.status IN ('submitted','in_review')) AS reviews_open,
      (SELECT COALESCE(SUM(amount),0) FROM hq_payments x WHERE x.user_id=u.id AND x.status='confirmed') AS paid_total
    FROM hq_users u LEFT JOIN hq_profiles p ON p.user_id=u.id
    WHERE (${q} = '' OR u.name ILIKE ${like} OR u.email ILIKE ${like} OR p.doc->>'headline' ILIKE ${like})
      AND (${f} = 'all'
        OR (${f} = 'paid' AND u.plan_until>${now})
        OR (${f} = 'trial' AND u.plan_until<=${now} AND u.trial_ends>${now})
        OR (${f} = 'expired' AND u.plan_until<=${now} AND u.trial_ends<=${now})
        OR (${f} = 'active' AND u.last_seen>${now - day})
        OR (${f} = 'nocv' AND p.user_id IS NULL)
        OR (${f} = 'reviews' AND EXISTS (SELECT 1 FROM hq_reviews r WHERE r.user_id=u.id AND r.status IN ('submitted','in_review'))))
    ORDER BY GREATEST(u.last_seen,u.created) DESC
    LIMIT 50 OFFSET ${Math.max(0, Math.min(200, page)) * 50}`;
}

export async function userDetail(db: Database, id: string) {
  const [u] = await db`SELECT id,name,email,created,last_seen,last_login,logins,plan,plan_tier,plan_until,trial_ends,autopilot,autopilot_min,daily_cap,email_apply
    FROM hq_users WHERE id=${id}`;
  if (!u) return null;
  const [profile] = await db`SELECT doc,cv_name,updated FROM hq_profiles WHERE user_id=${id}`;
  const [counts] = await db`SELECT
    (SELECT COUNT(*) FROM hq_matches WHERE user_id=${id} AND delivered IS NOT NULL) AS matches,
    (SELECT COUNT(*) FROM hq_matches WHERE user_id=${id} AND delivered IS NOT NULL AND score>=85) AS strong,
    (SELECT COUNT(*) FROM hq_applications WHERE user_id=${id}) AS applications,
    (SELECT COUNT(*) FROM hq_applications WHERE user_id=${id} AND status IN ('interview','offer')) AS interviews,
    (SELECT COUNT(*) FROM hq_resumes WHERE user_id=${id}) AS resumes`;
  const logins = await db`SELECT at,kind,ip,ua FROM hq_logins WHERE user_id=${id} ORDER BY at DESC LIMIT 25`;
  const activity = await db`SELECT kind,title,body,created FROM hq_activity WHERE user_id=${id} ORDER BY created DESC LIMIT 30`;
  const payments = await db`SELECT tier,amount,reference,status,created,note FROM hq_payments WHERE user_id=${id} ORDER BY created DESC LIMIT 20`;
  const reviews = await db`SELECT id,status,target_role,submitted,due,delivered,reviewer FROM hq_reviews WHERE user_id=${id} ORDER BY submitted DESC LIMIT 20`;
  return { user: u, profile: profile ?? null, counts, logins, activity, payments, reviews };
}

export const recentLogins = (db: Database) =>
  db`SELECT l.at,l.kind,l.ip,l.ua,u.id AS user_id,u.name,u.email,u.plan_tier,u.plan_until FROM hq_logins l JOIN hq_users u ON u.id=l.user_id
     ORDER BY l.at DESC LIMIT 150`;
