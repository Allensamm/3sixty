import { timingSafeEqual } from "node:crypto";
import { getDatabase } from "@/db/postgres";
import { settle } from "@/lib/hq/payments";
import { clientIp, logEvent } from "@/lib/hq/security";

// Flutterwave sends the customer back here after checkout (GET), and calls the
// same URL as its webhook (POST). Both only trust Flutterwave's verify API.
//   Webhook URL to set in Flutterwave → Settings → Webhooks: https://<your-domain>/api/flutterwave
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => Response.redirect(new URL(`/jobs?view=billing&${q}`, url.origin), 303);
  // Standard checkout returns ?status=&tx_ref=&transaction_id=. Test mode (and the
  // older modal) returns ?response=<json> with { id, txRef, status }. Accept both:
  // only the id is used, and the transaction is verified with Flutterwave anyway.
  let id = url.searchParams.get("transaction_id");
  let status = url.searchParams.get("status");
  const packed = url.searchParams.get("response");
  if (!id && packed) {
    try {
      const r = JSON.parse(packed) as { id?: number | string; status?: string };
      if (r.id != null) id = String(r.id);
      status ??= r.status ?? null;
    } catch {}
  }
  if (status === "cancelled") return back("payment=cancelled");
  if (!id) return back("payment=failed");
  try {
    const r = await settle(getDatabase(), id);
    return back(r.ok ? "upgraded=1" : "payment=failed");
  } catch (e) {
    console.error("flutterwave return", e);
    return back("payment=pending");
  }
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function POST(req: Request) {
  const hash = (process.env.FLW_SECRET_HASH || "").trim();
  if (!hash || !same(req.headers.get("verif-hash") || "", hash)) {
    await logEvent(getDatabase(), clientIp(req), null, "bad_webhook", "Flutterwave webhook without a valid signature");
    return new Response("unauthorized", { status: 401 });
  }
  const event = (await req.json().catch(() => null)) as { event?: string; data?: { id?: number } } | null;
  if (!event?.data?.id || (event.event && event.event !== "charge.completed")) return new Response("ok");
  try {
    const r = await settle(getDatabase(), event.data.id);
    return Response.json(r);
  } catch (e) {
    console.error("flutterwave webhook", e);
    return new Response("error", { status: 500 }); // Flutterwave retries.
  }
}
