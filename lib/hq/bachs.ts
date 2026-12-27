import { createHmac, timingSafeEqual } from "node:crypto";
import type { Database } from "@/db/postgres";
import { activate, PaymentError, reference } from "./payments";
import { tierById } from "./plans";
import { reportProblem } from "./problems";
import type { User } from "./types";

// Card payments on Bachs' hosted checkout (https://docs.bachs.io). Card details never reach 3sixty.
const key = () => (process.env.BACHS_SECRET_KEY || "").trim();
const sandbox = () => key().startsWith("sk_sandbox_");
// Sandbox checkouts accept made-up cards, so a sandbox key must never sell plans on the live site.
export const cardEnabled = () => !!key() && !(sandbox() && process.env.VERCEL_ENV === "production");

type Checkout = {
  checkout_id: string; checkout_url?: string; status: string; payment_status?: string | null;
  amount: string; currency: string; reference?: string | null; charge?: { status?: string } | null;
};

async function bachs(path: string, init?: { body: unknown; idempotencyKey: string }): Promise<Checkout> {
  let res: Response;
  try {
    res = await fetch((sandbox() ? "https://sandbox-api.bachs.io" : "https://api.bachs.io") + path, {
      method: init ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${key()}`,
        ...(init && { "Content-Type": "application/json", "Idempotency-Key": init.idempotencyKey }),
      },
      body: init && JSON.stringify(init.body),
      // Bachs gives webhooks ten seconds to answer, and answering one needs this call.
      signal: AbortSignal.timeout(init ? 20_000 : 7_000),
    });
  } catch (e) {
    console.error("bachs unreachable", e);
    throw new PaymentError(502, "Card checkout is unavailable right now. Please try again.");
  }
  const j = (await res.json().catch(() => null)) as (Checkout & { detail?: unknown; error_code?: string }) | null;
  if (res.ok && j) return j;
  console.error("bachs error", res.status, j?.error_code, j?.detail);
  throw new PaymentError(res.status === 404 ? 404 : 502, "Card checkout is unavailable right now. Please try again.");
}

/** Open a card checkout for a plan and return the hosted page to send the customer to. */
export async function startCheckout(db: Database, user: User, tierId: string, origin: string) {
  const tier = tierById(tierId);
  if (!tier) throw new PaymentError(400, "Choose a plan");
  if (!cardEnabled()) throw new PaymentError(503, "Card payments aren't available yet. Please try again later.");
  const id = crypto.randomUUID(), ref = reference();
  await db`INSERT INTO hq_payments(id,user_id,tier,amount,reference,created,method)
    VALUES(${id},${user.id},${tier.id},${tier.price},${ref},${Date.now()},'bachs')`;
  const checkout = await bachs("/v1/checkout-sessions", {
    idempotencyKey: id,
    body: {
      pricing: { currency: "USD", amount: tier.price.toFixed(2) },
      payment_method_types: ["USD_CARD", "NGN_CARD"],
      customer: { email: user.email, ...(user.name.trim() && { name: user.name.trim() }) },
      reference: ref,
      metadata: { payment_id: id, plan: tier.name },
      success_url: origin + "/api/bachs",
      cancel_url: origin + "/jobs?view=billing&payment=cancelled",
    },
  });
  if (!checkout.checkout_url?.startsWith("https://")) throw new PaymentError(502, "Card checkout is unavailable right now. Please try again.");
  // Kept so a payment can still be confirmed if its webhook never arrives.
  await db`UPDATE hq_payments SET claimed_reference=${checkout.checkout_id} WHERE id=${id}`;
  return { url: checkout.checkout_url };
}

export type Settled = "confirmed" | "processing" | "failed" | "unknown";

/**
 * Ask Bachs about a checkout and, if it was paid in full, switch the plan on.
 * Safe to call more than once: the redirect and both webhooks can all land here.
 */
export async function settleCheckout(db: Database, checkoutId: unknown): Promise<Settled> {
  if (typeof checkoutId !== "string" || !/^chk_[A-Za-z0-9_-]{1,100}$/.test(checkoutId)) return "unknown";
  let c: Checkout;
  try {
    c = await bachs("/v1/checkout-sessions/" + checkoutId);
  } catch (e) {
    if (e instanceof PaymentError && e.status === 404) return "unknown";
    throw e;
  }
  if (!c.reference) return "unknown";
  const [p] = await db`SELECT id,user_id,status,amount FROM hq_payments WHERE method='bachs' AND reference=${c.reference}`;
  if (!p) return "unknown";
  if (p.status !== "pending") return p.status === "confirmed" ? "confirmed" : "failed";
  if (c.status === "expired" || c.status === "cancelled") return "failed";
  if (c.status !== "completed" || c.payment_status !== "succeeded") return "processing";
  // The checkout keeps its USD price even when the card was charged in another currency.
  const charge = c.charge?.status;
  if (c.currency !== "USD" || !(Number(c.amount) >= Number(p.amount)) || (charge && !["succeeded", "overpaid"].includes(charge))) {
    await reportProblem(db, "payment", `Paid checkout ${c.reference} doesn't cover its $${p.amount} plan (${c.currency} ${c.amount}, ${charge ?? "no charge"})`, p.user_id);
    return "failed";
  }
  try {
    await activate(db, p.id, "bachs", "Paid by card");
  } catch (e) {
    // Another delivery confirmed it first.
    if (!(e instanceof PaymentError && e.status === 409)) throw e;
  }
  return "confirmed";
}

/** Confirm paid checkouts whose webhook and return visit both went missing. Run by the scheduled job. */
export async function recheckCheckouts(db: Database) {
  if (!cardEnabled()) return 0;
  const now = Date.now();
  const rows = await db`SELECT user_id,reference,claimed_reference FROM hq_payments WHERE method='bachs' AND status='pending'
    AND claimed_reference IS NOT NULL AND created>${now - 2 * 86_400_000} AND created<${now - 600_000} ORDER BY created DESC LIMIT 10`;
  const results = await Promise.allSettled(rows.map(async (r) => {
    if ((await settleCheckout(db, r.claimed_reference)) !== "confirmed") return false;
    await reportProblem(db, "payment", `Payment ${r.reference} was only confirmed by the scheduled check. Check the Bachs webhook.`, r.user_id);
    return true;
  }));
  return results.filter((r) => r.status === "fulfilled" && r.value).length;
}

/** Check X-Bachs-Signature-V2 (t=…,v1=…, one v1 per valid secret) over the raw body. */
export function validBachsSignature(raw: Uint8Array, header: string | null, secret: string, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.trim());
  const t = parts.find((p) => p.startsWith("t="))?.slice(2) ?? "";
  if (!/^\d{1,12}$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const expected = createHmac("sha256", secret).update(t + ".").update(raw).digest();
  return parts.some((p) => /^v1=[0-9a-f]{64}$/i.test(p) && timingSafeEqual(Buffer.from(p.slice(3), "hex"), expected));
}
