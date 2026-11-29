import type { Database } from "@/db/postgres";
import { activity } from "./agent";
import { mailEnabled, sendMail } from "./mail";
import { PLAN_DAYS, tierById } from "./plans";
import type { User } from "./types";

// Card payments run through Flutterwave's hosted checkout: the client is sent to
// Flutterwave's own payment page, never a card form on 3sixty. When they come back
// (and again through the webhook) the transaction is verified with Flutterwave's
// API before the plan switches on for 30 days.
const day = 86_400_000;
const FLW = "https://api.flutterwave.com/v3";
const secret = () => (process.env.FLW_SECRET_KEY || "").trim();
export const paymentsEnabled = () => /^FLWSECK/.test(secret());
export const flutterwaveTest = () => secret().includes("_TEST");

export class PaymentError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
// Short, unambiguous reference that is also Flutterwave's tx_ref.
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

/** Create a Flutterwave checkout for a plan and return the hosted payment page link. */
export async function requestPayment(db: Database, user: User, tierId: string, origin: string) {
  const tier = tierById(tierId);
  if (!tier) throw new PaymentError(400, "Choose a plan");
  if (!paymentsEnabled()) throw new PaymentError(503, "Card payments aren't switched on yet. Please contact support.");
  const ref = reference();
  await db`INSERT INTO hq_payments(id,user_id,tier,amount,reference,created,note)
    VALUES(${crypto.randomUUID()},${user.id},${tier.id},${tier.price},${ref},${Date.now()},${"Card · Flutterwave"})`;
  const data = (await flw("/payments", {
    method: "POST",
    body: {
      tx_ref: ref,
      amount: tier.price,
      currency: "USD",
      redirect_url: `${origin}/api/flutterwave`,
      payment_options: "card",
      customer: { email: user.email, name: user.name },
      customizations: { title: `3sixty ${tier.name}`, description: `3sixty ${tier.name}, 30 days` },
      meta: { user_id: user.id, tier: tier.id },
    },
  })) as { link?: string };
  if (!data.link || !data.link.startsWith("https://")) throw new PaymentError(502, "Flutterwave didn't return a checkout link");
  return { link: data.link, reference: ref, amount: tier.price, tier: tier.name };
}

type FlwTxn = { id: number; tx_ref: string; status: string; amount: number; currency: string; card?: { last_4digits?: string; type?: string } };

/**
 * Verify a Flutterwave transaction with their API and, if it really paid for the
 * plan it claims, switch the plan on. Safe to call more than once for one payment.
 */
export async function settle(db: Database, transactionId: string | number) {
  if (!/^\d{1,20}$/.test(String(transactionId))) return { ok: false, reason: "bad id" };
  const t = (await flw(`/transactions/${transactionId}/verify`)) as FlwTxn;
  const [p] = await db`SELECT * FROM hq_payments WHERE reference=${t.tx_ref}`;
  if (!p) return { ok: false, reason: "unknown reference" };
  if (p.status === "confirmed") return { ok: true, reason: "already confirmed" };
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
  db`SELECT id,tier,amount,reference,status,created,decided,note FROM hq_payments
     WHERE user_id=${user.id} AND status<>'pending' ORDER BY created DESC LIMIT 20`;

export const paymentQueue = (db: Database) =>
  db`SELECT p.*, u.name AS user_name, u.email AS user_email, u.plan_tier, u.plan_until FROM hq_payments p JOIN hq_users u ON u.id=p.user_id
     WHERE (p.status='pending' AND p.created>${Date.now() - 2 * day}) OR p.decided>${Date.now() - 30 * day}
     ORDER BY (p.status<>'pending'), p.created DESC LIMIT 200`;

/** Switch a paid plan on: it runs 30 days from now, or from the current end date if still active. */
async function activate(db: Database, id: string, by: string, note: string | null) {
  const now = Date.now();
  const [p] = await db`UPDATE hq_payments SET status='confirmed',decided=${now},decided_by=${by},note=COALESCE(${note},note)
    WHERE id=${id} AND status='pending' RETURNING user_id,tier,amount`;
  if (!p) throw new PaymentError(409, "Already handled");
  const tier = tierById(p.tier)!;
  const [u] = await db`UPDATE hq_users SET plan='paid',plan_tier=${tier.id},plan_reminded=0,
      plan_until=GREATEST(plan_until,${now}) + ${PLAN_DAYS * day}
    WHERE id=${p.user_id} RETURNING name,email,plan_until`;
  const until = new Date(u.plan_until).toDateString();
  await activity(db, p.user_id, "system", `Welcome to ${tier.name}`, `Payment of $${p.amount} received. Your plan runs until ${until}.`, "/jobs?view=billing");
  if (mailEnabled())
    await sendMail({
      to: u.email,
      subject: `You're on 3sixty ${tier.name}`,
      text: `Hi ${u.name.split(" ")[0]},\n\nWe've received your $${p.amount} payment. 3sixty ${tier.name} is active until ${until}.\n\n— 3sixty`,
    }).catch(() => {});
  return { until: u.plan_until };
}

/** Admin override for a payment that went through but didn't confirm on its own. */
export const confirmPayment = (db: Database, admin: User, id: string) => activate(db, id, admin.email, null);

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
      "Renew from Plan & billing to keep your agent sweeping.", "/jobs?view=billing");
    if (mailEnabled())
      await sendMail({
        to: u.email,
        subject: "Your 3sixty plan ends soon",
        text: `Hi ${u.name.split(" ")[0]},\n\nYour 3sixty ${tier?.name ?? ""} plan ends on ${new Date(u.plan_until).toDateString()}. Renew from Plan & billing to keep your agent sweeping.\n\n— 3sixty`,
      }).catch(() => {});
  }
  return due.length;
}
