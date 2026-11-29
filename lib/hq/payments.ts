import type { Database } from "@/db/postgres";
import { activity } from "./agent";
import { mailEnabled, sendMail } from "./mail";
import { PLAN_DAYS, tierById, type TierId } from "./plans";
import type { User } from "./types";

// Payoneer payment links: one per plan, created in the Payoneer account and set as
// environment variables. Clients pay there by card; an admin confirms the payment
// here, which activates the plan for 30 days.
const day = 86_400_000;
const LINK_ENV: Record<TierId, string> = {
  hunter: "PAYONEER_LINK_HUNTER",
  headhunter: "PAYONEER_LINK_HEADHUNTER",
  executive: "PAYONEER_LINK_EXECUTIVE",
};
export const payLink = (tier: TierId) => {
  const v = process.env[LINK_ENV[tier]] || "";
  return /^https:\/\//.test(v) ? v : "";
};
export const paymentsEnabled = () => (Object.keys(LINK_ENV) as TierId[]).some((t) => !!payLink(t));

export class PaymentError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
// Short, unambiguous reference the client puts in the Payoneer payment note.
function reference() {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return "3S-" + [...bytes].map((b) => abc[b % abc.length]).join("");
}

export async function requestPayment(db: Database, user: User, tierId: string) {
  const tier = tierById(tierId);
  if (!tier) throw new PaymentError(400, "Choose a plan");
  const link = payLink(tier.id);
  if (!link) throw new PaymentError(503, "Card payments for this plan aren't switched on yet. Please contact support.");
  // Reuse an open request for the same plan so repeated clicks don't pile up.
  const [open] = await db`SELECT reference FROM hq_payments WHERE user_id=${user.id} AND tier=${tier.id} AND status='pending' AND created>${Date.now() - 7 * day}`;
  const ref: string = open?.reference ?? reference();
  if (!open)
    await db`INSERT INTO hq_payments(id,user_id,tier,amount,reference,created) VALUES(${crypto.randomUUID()},${user.id},${tier.id},${tier.price},${ref},${Date.now()})`;
  return { link, reference: ref, amount: tier.price, tier: tier.name };
}

export const myPayments = (db: Database, user: User) =>
  db`SELECT id,tier,amount,reference,status,created,decided,note FROM hq_payments WHERE user_id=${user.id} ORDER BY created DESC LIMIT 20`;

export const paymentQueue = (db: Database) =>
  db`SELECT p.*, u.name AS user_name, u.email AS user_email, u.plan_tier, u.plan_until FROM hq_payments p JOIN hq_users u ON u.id=p.user_id
     WHERE p.status='pending' OR p.decided>${Date.now() - 30 * day} ORDER BY (p.status<>'pending'), p.created DESC LIMIT 200`;

/** Confirm a received payment: the plan runs 30 days from now, or from the current end date if still active. */
export async function confirmPayment(db: Database, admin: User, id: string) {
  const now = Date.now();
  const [p] = await db`UPDATE hq_payments SET status='confirmed',decided=${now},decided_by=${admin.email}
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

export async function rejectPayment(db: Database, admin: User, id: string, note: string) {
  const [p] = await db`UPDATE hq_payments SET status='rejected',decided=${Date.now()},decided_by=${admin.email},note=${note}
    WHERE id=${id} AND status='pending' RETURNING user_id,reference`;
  if (!p) throw new PaymentError(409, "Already handled");
  await activity(db, p.user_id, "system", "We couldn't match your payment",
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
