import { getDatabase } from "@/db/postgres";
import { receiveDeposit, validGreySignature } from "@/lib/hq/grey";
import { PaymentError } from "@/lib/hq/payments";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const secret = process.env.GREY_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook secret missing", { status: 503 });
  const signature = req.headers.get("x-webhook-signature");
  if (!signature) return new Response("Missing signature", { status: 401 });
  const raw = new Uint8Array(await req.arrayBuffer());
  if (!validGreySignature(raw, signature, secret)) return new Response("Invalid signature", { status: 401 });
  let event;
  try { event = JSON.parse(new TextDecoder().decode(raw)); }
  catch { return new Response("Invalid JSON", { status: 400 }); }
  if (!event || typeof event.event_type !== "string") return new Response("Invalid event", { status: 400 });
  if (event.event_type !== "transaction.received") return new Response(null, { status: 204 });
  try {
    await receiveDeposit(getDatabase(), event);
  } catch (e) {
    if (e instanceof PaymentError) return new Response(e.message, { status: e.status });
    throw e; // Return a server error so Grey can retry.
  }
  return new Response(null, { status: 204 });
}
