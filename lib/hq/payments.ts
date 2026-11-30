import type { Database } from "@/db/postgres";
import { activity } from "./agent";
import { mailEnabled, sendMail } from "./mail";
import { PLAN_DAYS, tierById } from "./plans";
import type { User } from "./types";

// In-flight card checkouts still return to the legacy verification endpoint.
const day = 86_400_000;
const FLW = "https://api.flutterwave.com/v3";
const secret = () => (process.env.FLW_SECRET_KEY || "").trim();

export class PaymentError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
// The customer can paste this short reference into the transfer memo.
function reference() {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return "3S-" + [...bytes].map((b) => abc[b % abc.length]).join("");
}

export type FlwFetch = (path: string, init?: { method?: string; body?: unknown }) => Promise<unknown>;
const flwFetch: FlwFetch = async (path, init) => {
  const res = await fetch(FLW + path, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => ({}))) as { status?: string; message?: string; data?: unknown };
  if (!res.ok || j.status !== "success" || !j.data) throw new PaymentError(502, j.message || `Flutterwave error ${res.status}`);
  return j.data;
};
// Swappable for tests.
let flw = flwFetch;
export const setFlutterwaveFetch = (f: FlwFetch) => void (flw = f);

export async function requestPayment(db: Database, user: User, tierId: string) {
  const tier = tierById(tierId);
  if (!tier) throw new PaymentError(400, "Choose a plan");
  const [payment] = await db`INSERT INTO hq_payments(id,user_id,tier,amount,reference,created,method)
    VALUES(${crypto.randomUUID()},${user.id},${tier.id},${tier.price},${reference()},${Date.now()},'grey')
    ON CONFLICT (user_id,tier) WHERE method='grey' AND status='pending'
    DO UPDATE SET tier=EXCLUDED.tier
    RETURNING id,tier,amount,reference,created,status,method,receipt_mime,claimed_reference,decided,note`;
  return payment;
}

type FlwTxn = { id: number; tx_ref: string; status: string; amount: number; currency: string; card?: { last_4digits?: string; type?: string } };

/**
 * Verify a Flutterwave transaction with their API and, if it really paid for the
 * plan it claims, switch the plan on. Safe to call more than once for one payment.
 */
export async function settle(db: Database, transactionId: string | number) {
  if (!/^\d{1,20}$/.test(String(transactionId))) return { ok: false, reason: "bad id" };
  const t = (await flw(`/transactions/${transactionId}/verify`)) as FlwTxn;
  const [p] = await db`SELECT id,status,amount FROM hq_payments WHERE method='flutterwave' AND reference=${t.tx_ref}`;
  if (!p) return { ok: false, reason: "unknown reference" };
  if (p.status === "confirmed") return { ok: true, reason: "already confirmed" };
  if (p.status !== "pending") return { ok: false, reason: "already handled" };
  if (t.status !== "successful") return { ok: false, reason: t.status };
  if (t.currency !== "USD" || Number(t.amount) < Number(p.amount)) {
    await db`UPDATE hq_payments SET status='rejected',decided=${Date.now()},decided_by='flutterwave',note=${`Amount mismatch: ${t.currency} ${t.amount}`}
      WHERE id=${p.id} AND status='pending'`;
    return { ok: false, reason: "amount mismatch" };
  }
  const card = t.card?.last_4digits ? ` · ${t.card.type ?? "Card"} •••• ${t.card.last_4digits}` : "";
  try {
    await activate(db, p.id, "flutterwave", `Flutterwave #${t.id}${card}`);
  } catch (e) {
    // The redirect and the webhook can arrive together: whichever lands second finds it done.
    if (e instanceof PaymentError && e.status === 409) return { ok: true, reason: "already confirmed" };
    throw e;
  }
  return { ok: true, reason: "confirmed" };
}

export const myPayments = (db: Database, user: User) =>
  db`SELECT id,tier,amount,reference,status,created,decided,note,method,receipt_mime,claimed_reference FROM hq_payments
     WHERE user_id=${user.id} AND (method='grey' OR status<>'pending')
     ORDER BY (status='pending') DESC,created DESC LIMIT 30`;

export const paymentQueue = (db: Database) =>
  db`SELECT p.id,p.user_id,p.tier,p.amount,p.reference,p.status,p.created,p.decided,p.decided_by,
       p.note,p.method,p.receipt_mime,p.claimed_reference,u.name AS user_name,u.email AS user_email
     FROM hq_payments p JOIN hq_users u ON u.id=p.user_id
     WHERE (p.status='pending' AND (p.method='grey' OR p.created>${Date.now() - 2 * day})) OR p.decided>${Date.now() - 30 * day}
     ORDER BY (p.status<>'pending'), (p.receipt_mime IS NOT NULL) DESC,p.created DESC LIMIT 200`;

/** Record the transfer, entitlement and customer notification in one atomic statement. */
export async function activate(db: Database, id: string, by: string, note: string | null, greyReference: string | null = null) {
  const now = Date.now();
  let result;
  try {
    result = await db`WITH paid AS (
      UPDATE hq_payments SET status='confirmed',decided=${now},decided_by=${by},
        note=COALESCE(${note},note),grey_reference=${greyReference}
      WHERE id=${id} AND status='pending' AND ((method='grey') = (${greyReference}::text IS NOT NULL))
      RETURNING user_id,tier,amount
    ), entitlement AS (
      UPDATE hq_users u SET plan='paid',plan_tier=p.tier,plan_reminded=0,
        plan_until=GREATEST(u.plan_until,${now}) + ${PLAN_DAYS * day}::bigint
      FROM paid p WHERE u.id=p.user_id RETURNING u.id,u.name,u.email,u.plan_until,p.tier,p.amount
    ), notify AS (
      INSERT INTO hq_activity(id,user_id,kind,title,body,link,created)
      SELECT ${crypto.randomUUID()},id,'system','Payment received',
        'Your $' || amount || ' payment is confirmed. Your plan is active.','/jobs?view=billing',${now} FROM entitlement
    ) SELECT * FROM entitlement`;
  } catch (e) {
    if ((e as { code?: string; constraint_name?: string }).code === "23505" &&
        (e as { constraint_name?: string }).constraint_name === "hq_payments_grey_reference_key")
      throw new PaymentError(409, "That Grey transfer has already been applied");
    throw e;
  }
  const [u] = result;
  if (!u) throw new PaymentError(409, "Payment already handled or transfer reference missing");
  const tier = tierById(u.tier)!;
  if (mailEnabled())
    await sendMail({
      to: u.email,
      subject: `You're on 3sixty ${tier.name}`,
      text: `Hi ${u.name.split(" ")[0]},\n\nWe've received your $${u.amount} payment. 3sixty ${tier.name} is active until ${new Date(u.plan_until).toDateString()}.\n\n— 3sixty`,
    }).catch(() => {});
  return { until: u.plan_until };
}

export async function confirmPayment(db: Database, admin: User, id: string, greyReference: string) {
  const [payment] = await db`SELECT method,amount,reference FROM hq_payments WHERE id=${id}`;
  if (!payment) throw new PaymentError(404, "Payment not found");
  if (payment.method !== "grey") return activate(db, id, admin.email, null);
  const ref = greyReference.trim().toUpperCase();
  if (!ref || ref === payment.reference) throw new PaymentError(400, "Enter the transaction reference from Grey");
  const [deposit] = await db`SELECT amount,currency,source_currency,client_reference FROM hq_grey_deposits WHERE reference=${ref}`;
  if (deposit && (Number(deposit.amount) !== payment.amount || deposit.currency !== "USD" || deposit.source_currency !== "USD" ||
      (deposit.client_reference && deposit.client_reference !== payment.reference)))
    throw new PaymentError(409, "The Grey deposit details do not match this payment");
  return activate(db, id, admin.email, "Bank transfer verified by 3sixty", ref);
}

export async function rejectPayment(db: Database, admin: User, id: string, note: string) {
  const [p] = await db`UPDATE hq_payments SET status='rejected',decided=${Date.now()},decided_by=${admin.email},note=${note}
    WHERE id=${id} AND status='pending' RETURNING user_id,reference`;
  if (!p) throw new PaymentError(409, "Already handled");
  await activity(db, p.user_id, "system", "We couldn't confirm your payment",
    `Reference ${p.reference}${note ? `: ${note}` : ""}. Contact us or try again from Plan & billing.`, "/jobs?view=billing");
}

/** Remind users three days before their plan ends, once per paid period. Run by the scheduled job. */
export async function renewalReminders(db: Database) {
  const now = Date.now();
  const due = await db`UPDATE hq_users SET plan_reminded=${now}
    WHERE plan_until>${now} AND plan_until<${now + 3 * day} AND plan_reminded<plan_until-${PLAN_DAYS * day}
    RETURNING id,name,email,plan_tier,plan_until`;
  for (const u of due) {
    const tier = tierById(u.plan_tier);
    const left = Math.ceil((u.plan_until - now) / day);
    await activity(db, u.id, "system", `Your ${tier?.name ?? ""} plan ends in ${left} day${left === 1 ? "" : "s"}`,
      "Renew from Plan & billing to keep 3sixty sweeping.", "/jobs?view=billing");
    if (mailEnabled())
      await sendMail({
        to: u.email,
        subject: "Your 3sixty plan ends soon",
        text: `Hi ${u.name.split(" ")[0]},\n\nYour 3sixty ${tier?.name ?? ""} plan ends on ${new Date(u.plan_until).toDateString()}. Renew from Plan & billing to keep 3sixty sweeping.\n\n— 3sixty`,
      }).catch(() => {});
  }
  return due.length;
}
