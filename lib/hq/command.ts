import type { Database } from "@/db/postgres";
import { aiEnabled } from "./ai";
import { cardEnabled } from "./bachs";
import { mailEnabled } from "./mail";
import { TIERS, tierById } from "./plans";
import { listProblems } from "./problems";
import { lockdown } from "./security";

// The admin home screen: what needs a person now, how the business is moving, and whether it is all running.
const hour = 3_600_000, day = 24 * hour;
export type Attention = {
  id: string; level: "critical" | "warning" | "chance"; title: string; detail: string; at: number;
  user?: string; tab?: string; mail?: { to: string; subject: string; body: string };
};
const first = (name: string) => name.trim().split(" ")[0] || "there";
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export async function command(db: Database, period: number) {
  const days = [7, 30, 90].includes(period) ? period : 30;
  const now = Date.now();
  // Daily columns, or weekly ones over 90 days, ending with today (UTC). Every number on the page uses this window.
  const size = (days === 90 ? 7 : 1) * day, n = days === 90 ? 13 : days;
  const start = (Math.floor(now / day) + 1) * day - n * size, before = start - n * size;
  // The owners' own accounts would distort every number while the customer base is small.
  const staff = (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

  const totals = db`WITH c AS (SELECT * FROM hq_users WHERE NOT (lower(email)=ANY(${staff}::text[]))),
      p AS (SELECT x.* FROM hq_payments x JOIN c ON c.id=x.user_id WHERE x.status='confirmed')
    SELECT (SELECT COUNT(*) FROM c) AS customers,
      (SELECT COUNT(*) FROM c WHERE created>=${start}) AS signups,
      (SELECT COUNT(*) FROM c WHERE created>=${before} AND created<${start}) AS signups_before,
      (SELECT COUNT(*) FROM c WHERE last_seen>${now - 5 * 60_000}) AS online,
      (SELECT COUNT(*) FROM c WHERE last_seen>${now - day}) AS active_1d,
      (SELECT COUNT(*) FROM c WHERE last_seen>${now - 7 * day}) AS active_7d,
      (SELECT COUNT(*) FROM c WHERE plan_until>${now}) AS paying,
      (SELECT COUNT(*) FROM c WHERE plan_until<=${now} AND trial_ends>${now}) AS trials,
      (SELECT COALESCE(SUM(amount),0) FROM p WHERE decided>=${start}) AS revenue,
      (SELECT COALESCE(SUM(amount),0) FROM p WHERE decided>=${before} AND decided<${start}) AS revenue_before,
      (SELECT COALESCE(SUM(amount),0) FROM p) AS revenue_all`;
  const funnel = db`WITH c AS (SELECT id FROM hq_users WHERE created>=${start} AND NOT (lower(email)=ANY(${staff}::text[])))
    SELECT COUNT(*) AS signed_up,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM hq_profiles x WHERE x.user_id=c.id)) AS cv,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM hq_matches x WHERE x.user_id=c.id AND x.delivered IS NOT NULL)) AS matched,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM hq_applications x WHERE x.user_id=c.id)) AS applied,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM hq_payments x WHERE x.user_id=c.id)) AS checkout,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM hq_payments x WHERE x.user_id=c.id AND x.status='confirmed')) AS paid
    FROM c`;

  const trend = db`WITH c AS (SELECT id,created FROM hq_users WHERE NOT (lower(email)=ANY(${staff}::text[])))
    SELECT 'signups' AS k,(created-${start}::bigint)/${size}::bigint AS b,COUNT(*) AS n FROM c WHERE created>=${start} GROUP BY 2
    UNION ALL SELECT 'active',(l.at-${start}::bigint)/${size}::bigint,COUNT(DISTINCT l.user_id) FROM hq_logins l JOIN c ON c.id=l.user_id WHERE l.at>=${start} GROUP BY 2
    UNION ALL SELECT 'revenue',(p.decided-${start}::bigint)/${size}::bigint,SUM(p.amount) FROM hq_payments p JOIN c ON c.id=p.user_id
      WHERE p.status='confirmed' AND p.decided>=${start} GROUP BY 2`;

  const feed = db`SELECT f.*,u.name FROM (
      (SELECT kind AS k,user_id,at,'' AS t FROM hq_logins WHERE kind='signup' ORDER BY at DESC LIMIT 25)
      UNION ALL (SELECT kind,user_id,at,'' FROM hq_logins WHERE kind<>'signup' ORDER BY at DESC LIMIT 12)
      UNION ALL (SELECT 'paid',user_id,decided,'$' || amount FROM hq_payments WHERE status='confirmed' ORDER BY decided DESC LIMIT 25)
      UNION ALL (SELECT 'checkout',user_id,created,'$' || amount FROM hq_payments WHERE method='bachs' AND status='pending' ORDER BY created DESC LIMIT 25)
      UNION ALL (SELECT CASE WHEN by_agent THEN 'autopilot' ELSE 'applied' END,user_id,created,title || ' at ' || company FROM hq_applications ORDER BY created DESC LIMIT 25)
      UNION ALL (SELECT 'review',user_id,submitted,target_role FROM hq_reviews ORDER BY submitted DESC LIMIT 25)
    ) f JOIN hq_users u ON u.id=f.user_id ORDER BY f.at DESC LIMIT 60`;

  const people = db`WITH c AS (SELECT u.*,EXISTS (SELECT 1 FROM hq_profiles x WHERE x.user_id=u.id) AS cv,
        (SELECT COUNT(*) FROM hq_matches m WHERE m.user_id=u.id AND m.delivered IS NOT NULL) AS matches,
        (SELECT MAX(created) FROM hq_payments p WHERE p.user_id=u.id AND p.method='bachs' AND p.status='pending') AS tried
      FROM hq_users u WHERE NOT (lower(u.email)=ANY(${staff}::text[])))
    SELECT id,name,email,created,trial_ends,plan_until,plan_tier,cv,matches,tried,
      CASE WHEN plan_until>${now} AND plan_until<${now + 3 * day} THEN 'renewal'
        WHEN plan_until<=${now} AND tried>${now - 7 * day} AND tried<${now - hour / 2} THEN 'checkout'
        WHEN plan_until<=${now} AND cv AND trial_ends>${now - 3 * day} AND trial_ends<${now + day} THEN 'trial'
        WHEN NOT cv AND created>${now - 14 * day} AND created<${now - day} THEN 'nocv' END AS why
    FROM c WHERE (plan_until>${now} AND plan_until<${now + 3 * day}) OR (plan_until<=${now} AND tried>${now - 7 * day})
      OR trial_ends>${now - 3 * day} OR created>${now - 14 * day}
    ORDER BY created DESC LIMIT 200`;
  const ops = db`SELECT
    (SELECT COUNT(*) FROM hq_reviews WHERE status IN ('submitted','in_review')) AS reviews,
    (SELECT COUNT(*) FROM hq_reviews WHERE status IN ('submitted','in_review') AND due<${now}) AS overdue,
    (SELECT MIN(due) FROM hq_reviews WHERE status IN ('submitted','in_review')) AS next_due,
    (SELECT COUNT(*) FROM hq_payments WHERE method='grey' AND status='pending' AND receipt_mime IS NOT NULL) AS receipts,
    (SELECT COUNT(*) FROM hq_security_events WHERE kind='bad_webhook' AND detail LIKE 'Bachs%' AND at>${now - day}) AS bad_webhooks,
    (SELECT MAX(finished) FROM hq_discovery_runs) AS sweep,
    (SELECT COUNT(*) FROM hq_companies WHERE status='ok') AS boards_ok,
    (SELECT COUNT(*) FROM hq_companies WHERE status='error') AS boards_failed,
    (SELECT status FROM scans WHERE finished IS NOT NULL ORDER BY started DESC LIMIT 1) AS scan,
    (SELECT finished FROM scans WHERE finished IS NOT NULL ORDER BY started DESC LIMIT 1) AS scan_at,
    (SELECT string_agg(id,', ') FROM source_state WHERE report->>'status'='error' AND success<${now - 2 * day}) AS dead_sources`;

  const [[t], [f], points, events, who, [o], problems, lock, tiers] = await Promise.all([
    totals, funnel, trend, feed, people, ops, listProblems(db), lockdown(db),
    db`SELECT plan_tier,COUNT(*) AS n FROM hq_users WHERE plan_until>${now} AND NOT (lower(email)=ANY(${staff}::text[])) GROUP BY 1`,
  ]);

  const series = Array.from({ length: n }, (_, i) => {
    const at = (k: string) => Number(points.find((p) => p.k === k && Number(p.b) === i)?.n ?? 0);
    return { from: start + i * size, to: start + (i + 1) * size - day, signups: at("signups"), active: at("active"), revenue: at("revenue") };
  });

  const items: Attention[] = [];
  const add = (a: Attention) => items.push(a);
  if (lock.on) add({ id: "lock", level: "critical", title: "3sixty is locked down", detail: "Customers see a maintenance message.", at: now, tab: "security" });
  if (!cardEnabled()) add({ id: "card", level: "critical", title: "Nobody can pay", detail: "The Bachs key is missing, or it's a sandbox key on the live site.", at: now });
  for (const p of problems.filter((x) => x.area === "payment").slice(0, 5))
    add({ id: "p" + p.detail + p.user_id, level: "critical", title: p.name ? `Payment problem for ${p.name}` : "Payment problem", detail: p.message, at: p.last, tab: "problems" });
  const other = problems.filter((x) => x.area !== "payment");
  if (other.length) add({ id: "problems", level: "warning", title: `${plural(other.length, "open problem")}`, detail: `Latest: ${other[0].message}`, at: other[0].last, tab: "problems" });
  if (!o.sweep || o.sweep < now - 10 * hour) add({ id: "sweep", level: "critical", title: "Job matching has stopped", detail: "No sweep has finished in the last 10 hours. Check the GitHub Action.", at: o.sweep ?? 0 });
  if (o.overdue) add({ id: "overdue", level: "critical", title: `${plural(o.overdue, "CV review")} overdue`, detail: "Past the turnaround you promised.", at: o.next_due, tab: "reviews" });
  else if (o.next_due && o.next_due < now + 6 * hour) add({ id: "due", level: "warning", title: "A CV review is due within 6 hours", detail: `${plural(o.reviews, "review")} open.`, at: o.next_due, tab: "reviews" });
  if (o.receipts) add({ id: "receipts", level: "warning", title: `${plural(o.receipts, "bank transfer receipt")} to check`, detail: "The customer is waiting for their plan.", at: now, tab: "payments" });
  if (o.bad_webhooks) add({ id: "hook", level: "warning", title: `${plural(o.bad_webhooks, "Bachs notification")} rejected today`, detail: "Usually a stranger probing. If a real payment is missing, check BACHS_WEBHOOK_SECRET.", at: now, tab: "security" });
  if (o.scan === "interrupted" || o.scan === "failed") add({ id: "scan", level: "warning", title: "The last freelance scan failed", detail: "Job matching runs separately and isn't affected.", at: o.scan_at });

  const chances = ["checkout", "trial", "renewal", "nocv"];
  for (const u of who.filter((x) => x.why).sort((a, b) => chances.indexOf(a.why) - chances.indexOf(b.why)).slice(0, 12)) {
    const hi = `Hi ${first(u.name)},\n\n`, end = "\n\nJust reply to this email, I read every message.";
    const base = { id: u.why + u.id, level: "chance" as const, user: u.id as string };
    if (u.why === "checkout") add({ ...base, title: `${u.name} opened checkout but hasn't paid`, detail: "Closest to paying. Ask what stopped them.", at: u.tried,
      mail: { to: u.email, subject: "Did something go wrong at checkout?", body: `${hi}I noticed you started choosing a 3sixty plan but didn't finish. Was there a problem with the payment, or a question I can answer?${end}` } });
    else if (u.why === "trial") add({ ...base, title: `${u.name}'s trial ${u.trial_ends > now ? "ends today" : "just ended"}`, detail: `${plural(u.matches, "role")} delivered so far.`, at: u.trial_ends,
      mail: { to: u.email, subject: "How was your 3sixty trial?", body: `${hi}Your 3sixty trial ${u.trial_ends > now ? "is about to end" : "has just ended"}. Were the roles we found a good fit? If anything missed the mark, tell me and I'll help.${end}` } });
    else if (u.why === "renewal") add({ ...base, title: `${u.name}'s ${tierById(u.plan_tier)?.name ?? ""} plan ends soon`, detail: "Plans don't renew by themselves.", at: u.plan_until,
      mail: { to: u.email, subject: "Your 3sixty plan ends soon", body: `${hi}Your 3sixty plan ends on ${new Date(u.plan_until).toDateString()}. How has it been working for you? You can renew any time from Plan & billing, and new days are added to the end.${end}` } });
    else add({ ...base, title: `${u.name} hasn't uploaded a CV`, detail: "They can't get matches until they do.", at: u.created,
      mail: { to: u.email, subject: "Can I help you get started?", body: `${hi}Thanks for joining 3sixty. Once you upload your CV, we can start finding roles that fit you. Did you run into any trouble?${end}` } });
  }

  const rank = { critical: 0, warning: 1, chance: 2 };
  items.sort((a, b) => rank[a.level] - rank[b.level]);
  return {
    now, days, totals: t, funnel: f, series, feed: events, attention: items, problems: problems.length, reviews: o.reviews,
    planValue: tiers.reduce((a, x) => a + (TIERS.find((p) => p.id === tierById(x.plan_tier)?.id)?.price ?? 0) * Number(x.n), 0),
    health: [
      { name: "Job matching", ok: !!o.sweep && o.sweep > now - 10 * hour, at: o.sweep, note: `${o.boards_ok} boards OK, ${o.boards_failed} failing` },
      { name: "Freelance scan", ok: !["interrupted", "failed"].includes(o.scan), at: o.scan_at, note: ["interrupted", "failed"].includes(o.scan) ? "The last run didn't finish" : o.dead_sources ? `No data from: ${o.dead_sources}` : "All sources OK" },
      { name: "Card payments", ok: cardEnabled(), at: null, note: cardEnabled() ? "Bachs key set" : "Not configured" },
      { name: "Email", ok: mailEnabled(), at: null, note: mailEnabled() ? "Configured" : "Not configured" },
      { name: "AI writer", ok: aiEnabled(), at: null, note: aiEnabled() ? "Configured" : "Not configured, using templates" },
    ],
  };
}

export const allPayments = (db: Database) =>
  db`SELECT p.id,p.user_id,p.tier,p.amount,p.reference,p.status,p.created,p.decided,p.decided_by,p.note,p.method,p.receipt_mime,
      u.name,u.email FROM hq_payments p JOIN hq_users u ON u.id=p.user_id
    ORDER BY GREATEST(p.created,COALESCE(p.decided,0)) DESC LIMIT 200`;
