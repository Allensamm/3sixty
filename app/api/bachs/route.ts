import { getDatabase } from "@/db/postgres";
import { settleCheckout, validBachsSignature } from "@/lib/hq/bachs";
import { reportProblem } from "@/lib/hq/problems";
import { clientIp, logEvent } from "@/lib/hq/security";

// Bachs returns the customer here after paying (GET ?checkout_id=) and posts its
// webhooks to the same URL. Both confirm the payment with Bachs' API.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => Response.redirect(new URL(`/jobs?view=billing&${q}`, url.origin), 303);
  try {
    // The card can still be settling when the customer lands, so look again briefly.
    for (let tries = 0; tries < 3; tries++) {
      if (tries) await new Promise((r) => setTimeout(r, 1500));
      const result = await settleCheckout(getDatabase(), url.searchParams.get("checkout_id"));
      if (result === "confirmed") return back("upgraded=1");
      if (result !== "processing") return back("payment=failed");
    }
  } catch (e) {
    console.error("bachs return", e);
  }
  return back("payment=pending"); // The webhook finishes the job.
}

export async function POST(req: Request) {
  const secret = (process.env.BACHS_WEBHOOK_SECRET || "").trim();
  if (!secret) return new Response("Webhook secret missing", { status: 503 });
  const raw = new Uint8Array(await req.arrayBuffer());
  if (!validBachsSignature(raw, req.headers.get("x-bachs-signature-v2"), secret)) {
    await logEvent(getDatabase(), clientIp(req), null, "bad_webhook", "Bachs webhook without a valid signature");
    return new Response("Invalid signature", { status: 400 });
  }
  let event: { type?: string; data?: { checkout_id?: unknown } } | null;
  try { event = JSON.parse(new TextDecoder().decode(raw)); }
  catch { return new Response("Invalid JSON", { status: 400 }); }
  if (event?.type !== "checkout.completed" && event?.type !== "collection.succeeded") return new Response("ok");
  try {
    const result = await settleCheckout(getDatabase(), event.data?.checkout_id);
    // Paid, but the checkout hasn't caught up yet: a 5xx makes Bachs deliver again.
    return new Response(result, { status: result === "processing" ? 503 : 200 });
  } catch (e) {
    console.error("bachs webhook", e);
    await reportProblem(getDatabase(), "payment", e);
    return new Response("error", { status: 500 });
  }
}
