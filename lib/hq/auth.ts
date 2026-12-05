import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import type { Database } from "@/db/postgres";
import { TRIAL, tierById } from "./plans";
import type { User } from "./types";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;
export const SESSION_COOKIE = "hq_session";
const day = 86_400_000;
const SESSION_DAYS = 30;
export const TRIAL_DAYS = 3;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize("NFKC"), salt, 64);
  return "scrypt$" + salt.toString("base64") + "$" + key.toString("base64");
}
export async function verifyPassword(password: string, stored: string) {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = await scryptAsync(
    password.normalize("NFKC"),
    Buffer.from(salt, "base64"),
    expected.length,
  );
  return timingSafeEqual(actual, expected);
}
const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function createSession(db: Database, userId: string, kind: "login" | "signup" = "login") {
  const token = randomBytes(32).toString("base64url"),
    now = Date.now();
  // Sign-in log for the admin CRM.
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || h.get("x-real-ip") || "").split(",")[0].trim().slice(0, 64);
  const ua = (h.get("user-agent") || "").slice(0, 300);
  await db`INSERT INTO hq_logins(id,user_id,at,kind,ip,ua) VALUES(${crypto.randomUUID()},${userId},${now},${kind},${ip},${ua})`;
  await db`UPDATE hq_users SET last_login=${now},last_seen=${now},logins=logins+1 WHERE id=${userId}`;
  await db`INSERT INTO hq_sessions(token_hash,user_id,created,expires)
    VALUES(${tokenHash(token)},${userId},${now},${now + SESSION_DAYS * day})`;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}
export async function destroySession(db: Database) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db`DELETE FROM hq_sessions WHERE token_hash=${tokenHash(token)}`;
  jar.delete(SESSION_COOKIE);
}
export async function currentUser(db: Database): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await db`SELECT u.* FROM hq_sessions s JOIN hq_users u ON u.id=s.user_id
    WHERE s.token_hash=${tokenHash(token)} AND s.expires>${Date.now()}`;
  return (rows[0] as User) ?? null;
}

/** Listed in ADMIN_EMAILS *and* has proven they own that inbox. Without the second part,
 *  anyone could sign up with an admin's address before they do and inherit admin access. */
export function isAdmin(user: User | null) {
  if (!user || !(user.email_verified > 0)) return false;
  const admins = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(user.email.toLowerCase());
}
/** Email ownership: a one-time link, valid for 24 hours, stored only as a hash. */
export async function createVerifyToken(db: Database, userId: string) {
  const token = randomBytes(32).toString("base64url");
  await db`DELETE FROM hq_verify WHERE user_id=${userId} OR expires<${Date.now()}`;
  await db`INSERT INTO hq_verify(token_hash,user_id,expires) VALUES(${tokenHash(token)},${userId},${Date.now() + day})`;
  return token;
}
export async function useVerifyToken(db: Database, token: string) {
  if (!/^[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const [r] = await db`DELETE FROM hq_verify WHERE token_hash=${tokenHash(token)} RETURNING user_id,expires`;
  if (!r || Number(r.expires) < Date.now()) return null;
  await db`UPDATE hq_users SET email_verified=${Date.now()} WHERE id=${r.user_id}`;
  return r.user_id as string;
}
/** Elevated emails (admins, reviewers) that still need to prove ownership. */
export function wantsElevation(user: User) {
  const list = [process.env.ADMIN_EMAILS, process.env.REVIEWER_EMAILS].join(",").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(user.email.toLowerCase()) && !(user.email_verified > 0);
}

// Scheduled jobs (Vercel Cron, GitHub Actions) authenticate with CRON_SECRET.
export function isCron(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(req.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Five failures per email+IP in 15 minutes locks that pair for the rest of the window.
export async function throttled(db: Database, key: string) {
  const rows =
    await db`SELECT failures,window_start FROM hq_login_attempts WHERE key=${key}`;
  return (
    !!rows.length &&
    rows[0].failures >= 5 &&
    rows[0].window_start > Date.now() - 15 * 60_000
  );
}
export async function recordFailure(db: Database, key: string) {
  const now = Date.now();
  await db`INSERT INTO hq_login_attempts(key,failures,window_start) VALUES(${key},1,${now})
    ON CONFLICT(key) DO UPDATE SET
      failures=CASE WHEN hq_login_attempts.window_start<${now - 15 * 60_000} THEN 1 ELSE hq_login_attempts.failures+1 END,
      window_start=CASE WHEN hq_login_attempts.window_start<${now - 15 * 60_000} THEN ${now} ELSE hq_login_attempts.window_start END`;
}
export async function clearFailures(db: Database, key: string) {
  await db`DELETE FROM hq_login_attempts WHERE key=${key}`;
}

/** Where the account stands: a paid tier while plan_until is ahead, else the trial, else expired. */
export function trialState(user: User, now = Date.now()) {
  const tier = user.plan_until > now ? tierById(user.plan_tier) : null;
  const trial = !tier && user.trial_ends > now;
  const duration = Math.max(1, user.trial_ends - user.created);
  return {
    plan: tier ? tier.id : trial ? "trial" : "expired",
    paid: !!tier,
    tierName: tier?.name ?? (trial ? TRIAL.name : "No active plan"),
    limits: tier ?? TRIAL,
    active: !!tier || trial,
    paidUntil: tier ? user.plan_until : 0,
    days: Math.ceil(duration / day),
    daysLeft: Math.max(0, Math.ceil(((tier ? user.plan_until : user.trial_ends) - now) / day)),
    elapsed: Math.min(1, Math.max(0, (now - user.created) / duration)),
  };
}
