/* eslint-disable @typescript-eslint/no-explicit-any -- untyped JSON from third-party APIs */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Database } from "@/db/postgres";
import type { User } from "./types";

// Stripe through its REST API. Checkout needs STRIPE_SECRET_KEY and STRIPE_PRICE_ID;
// the webhook needs STRIPE_WEBHOOK_SECRET.
export const billingEnabled = () => !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID);
export const PRICE_LABEL = process.env.NEXT_PUBLIC_PRICE_LABEL || "$29/month";

async function stripe(path: string, params: Record<string, string>) {
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await r.json()) as { error?: { message?: string }; url?: string };
  if (!r.ok) throw new Error(body?.error?.message || "Stripe returned " + r.status);
  return body;
}

export async function checkoutUrl(user: User, origin: string) {
  const params: Record<string, string> = {
    mode: "subscription",
    "line_items[0][price]": process.env.STRIPE_PRICE_ID!,
    "line_items[0][quantity]": "1",
    client_reference_id: user.id,
    success_url: origin + "/jobs?upgraded=1",
    cancel_url: origin + "/jobs?view=billing",
    allow_promotion_codes: "true",
  };
  if (user.stripe_customer) params.customer = user.stripe_customer;
  else params.customer_email = user.email;
  return (await stripe("checkout/sessions", params)).url!;
}
export async function portalUrl(user: User, origin: string) {
  if (!user.stripe_customer) throw new Error("No subscription yet");
  return (await stripe("billing_portal/sessions", { customer: user.stripe_customer, return_url: origin + "/jobs?view=billing" })).url!;
}

/** Verify Stripe-Signature (t=…,v1=…) over the raw body; rejects events older than five minutes. */
export function verifyStripe(raw: string, header: string | null) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${raw}`).digest();
  return header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .some((p) => {
      const given = Buffer.from(p.slice(3), "hex");
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
}

export async function handleStripeEvent(db: Database, event: { type: string; data: { object: Record<string, any> } }) {
  const o = event.data.object;
  if (event.type === "checkout.session.completed" && o.client_reference_id) {
    await db`UPDATE hq_users SET plan='pro',stripe_customer=${o.customer} WHERE id=${o.client_reference_id}`;
    await db`INSERT INTO hq_activity(id,user_id,kind,title,body,created)
      VALUES(${crypto.randomUUID()},${o.client_reference_id},'system','Welcome to 3sixty Pro','Your agent now delivers every strong match, with no trial limits.',${Date.now()})`;
  } else if (event.type === "customer.subscription.deleted") {
    await db`UPDATE hq_users SET plan='expired' WHERE stripe_customer=${o.customer}`;
  } else if (event.type === "customer.subscription.updated") {
    const live = ["active", "trialing", "past_due"].includes(o.status);
    await db`UPDATE hq_users SET plan=${live ? "pro" : "expired"} WHERE stripe_customer=${o.customer}`;
  }
}
