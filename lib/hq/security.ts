import type { Database } from "@/db/postgres";
import { mailEnabled, sendMail } from "./mail";

// Self-protection: rate limits, a security event log, automatic IP bans, and a lockdown
// switch that pauses the app (and every outside API it calls) without deleting anything.
const MIN = 60_000;

/** The caller's IP. On Vercel the platform sets these headers; clients can't override them there. */
export function clientIp(req: Request) {
  const h = req.headers;
  return (h.get("x-vercel-forwarded-for") || h.get("x-real-ip") || h.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64);
}
const loopback = (ip: string) => !ip || /^(::1|::ffff:127\.|127\.)/.test(ip);

/** Fixed-window counter shared by every server instance. Returns true when over the limit. */
export async function overLimit(db: Database, key: string, max: number, windowMs: number) {
  const now = Date.now();
  const [r] = await db`INSERT INTO hq_login_attempts(key,failures,window_start) VALUES(${"rl|" + key},1,${now})
    ON CONFLICT(key) DO UPDATE SET
      failures=CASE WHEN hq_login_attempts.window_start<${now - windowMs} THEN 1 ELSE hq_login_attempts.failures+1 END,
      window_start=CASE WHEN hq_login_attempts.window_start<${now - windowMs} THEN ${now} ELSE hq_login_attempts.window_start END
    RETURNING failures`;
  return Number(r.failures) > max;
}

// ── Event log and automatic bans ───────────────────────────────────────────
const BAN_THRESHOLD = 25, BAN_WINDOW = 10 * MIN, BAN_HOURS = 24;
export type SecurityKind = "forbidden" | "bad_origin" | "rate_limited" | "bad_webhook" | "bad_cron" | "too_large" | "banned_hit" | "lockdown" | "admin_action";

export async function logEvent(db: Database, ip: string, userId: string | null, kind: SecurityKind, detail: string) {
  const now = Date.now();
  try { await db`INSERT INTO hq_security_events(id,at,ip,user_id,kind,detail) VALUES(${crypto.randomUUID()},${now},${ip},${userId},${kind},${detail.slice(0, 300)})`; } catch { return; }
  if (loopback(ip) || kind === "admin_action" || kind === "lockdown") return;
  const [{ n }] = await db`SELECT COUNT(*) AS n FROM hq_security_events WHERE ip=${ip} AND at>${now - BAN_WINDOW} AND kind<>'admin_action'`;
  if (Number(n) < BAN_THRESHOLD) return;
  const [ins] = await db`INSERT INTO hq_bans(ip,until,reason,at) VALUES(${ip},${now + BAN_HOURS * 3_600_000},${`${n} suspicious requests in 10 minutes (last: ${kind})`},${now})
    ON CONFLICT(ip) DO NOTHING RETURNING ip`;
  bans.delete(ip);
  if (ins && mailEnabled())
    for (const to of (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean))
      await sendMail({ to, subject: `3sixty security: ${ip} banned for ${BAN_HOURS}h`, text: `${n} suspicious requests from ${ip} in 10 minutes (latest: ${kind} · ${detail}).\nReview it in /admin → Security.` }).catch(() => {});
}

const bans = new Map<string, { until: number; checked: number }>();
export async function isBanned(db: Database, ip: string) {
  if (loopback(ip)) return false;
  const now = Date.now(), c = bans.get(ip);
  if (c && now - c.checked < MIN) return c.until > now;
  const [b] = await db`SELECT until FROM hq_bans WHERE ip=${ip}`;
  bans.set(ip, { until: b ? Number(b.until) : 0, checked: now });
  return !!b && Number(b.until) > now;
}

// ── Lockdown ───────────────────────────────────────────────────────────────
let lock: { on: boolean; checked: number; reason: string } | null = null;
/** True when the app is paused: by the LOCKDOWN env var (works even if the database is compromised) or from /admin. */
export async function lockdown(db: Database) {
  if (process.env.LOCKDOWN === "1") return { on: true, reason: "LOCKDOWN environment variable" };
  const now = Date.now();
  if (lock && now - lock.checked < 15_000) return lock;
  let s: { value?: unknown } | undefined;
  try { [s] = await db`SELECT value FROM hq_settings WHERE key='lockdown'`; } catch { s = undefined; }
  const v = (s?.value ?? {}) as { on?: boolean; reason?: string };
  lock = { on: !!v.on, reason: v.reason ?? "", checked: now };
  return lock;
}
export async function setLockdown(db: Database, on: boolean, by: string, reason: string) {
  await db`INSERT INTO hq_settings(key,value,updated) VALUES('lockdown',${JSON.stringify({ on, reason, by })}::jsonb,${Date.now()})
    ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated=EXCLUDED.updated`;
  lock = null;
}

export async function securityOverview(db: Database) {
  const now = Date.now();
  const events = await db`SELECT at,ip,kind,detail,user_id FROM hq_security_events WHERE kind NOT LIKE 'problem%' ORDER BY at DESC LIMIT 150`;
  const top = await db`SELECT ip, COUNT(*) AS n, MAX(at) AS last FROM hq_security_events WHERE at>${now - 86_400_000} AND kind<>'admin_action' AND kind NOT LIKE 'problem%' GROUP BY ip ORDER BY n DESC LIMIT 10`;
  const banned = await db`SELECT ip,until,reason,at FROM hq_bans WHERE until>${now} ORDER BY at DESC`;
  const [{ sessions }] = await db`SELECT COUNT(*) AS sessions FROM hq_sessions WHERE expires>${now}`;
  return { lockdown: await lockdown(db), envLock: process.env.LOCKDOWN === "1", events, top, banned, sessions: Number(sessions) };
}

export { safePath } from "./safe-path";
