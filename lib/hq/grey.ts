import { createHmac, timingSafeEqual } from "node:crypto";
import type { Database } from "@/db/postgres";
import { inspect } from "./file-guard";
import { activate, PaymentError } from "./payments";

export function validGreySignature(raw: Uint8Array, header: string | null, secret: string) {
  if (!secret || !header || !/^sha256=[0-9a-f]{64}$/i.test(header)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(header.slice(7), "hex"));
}

const field = (value: unknown) => typeof value === "string" && value.trim().length <= 200 ? value.trim() : "";

// Run after either the webhook or a customer's receipt details arrive. Only a signed
// deposit can activate a plan. A bank memo is not guaranteed to reach Grey.
export async function reconcileDeposit(db: Database, reference: string) {
  const matches = await db`SELECT p.id FROM hq_grey_deposits d JOIN hq_payments p ON
    (CASE WHEN d.client_reference IS NOT NULL THEN d.client_reference=p.reference
       ELSE d.reference=p.claimed_reference AND d.sender_last4=p.claimed_last4 END)
    WHERE d.reference=${reference} AND p.method='grey' AND p.status='pending'
      AND d.currency='USD' AND d.source_currency='USD' AND d.amount=p.amount
      AND d.created>=p.created AND NOT EXISTS (SELECT 1 FROM hq_payments WHERE grey_reference=d.reference)
    LIMIT 2`;
  if (matches.length !== 1) return;
  try {
    await activate(db, matches[0].id, "grey", "Bank transfer received", reference);
  } catch (e) {
    // Another delivery or an admin may already have recorded the transfer.
    if (!(e instanceof PaymentError && e.status === 409)) throw e;
  }
}

export async function receiveDeposit(db: Database, event: Record<string, unknown>) {
  if (event.event_type !== "transaction.received" || event.status !== "completed") return;
  const id = field(event.transaction_id), reference = field(event.transaction_reference).toUpperCase();
  const amount = event.amount;
  const source = field(event.source_currency), currency = field(event.destination_currency);
  const created = Date.parse(field(event.created_at));
  if (!id || !reference || typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 ||
      !source || !currency || !Number.isFinite(created)) throw new PaymentError(400, "Invalid Grey deposit");
  const sender = event.sender as { name?: unknown; account_number?: unknown } | null;
  const last4 = field(sender?.account_number).match(/\d{4}$/)?.[0] ?? null;
  await db`INSERT INTO hq_grey_deposits(transaction_id, reference, client_reference, amount,
    source_currency, currency, sender_name, sender_last4, created)
    VALUES(${id},${reference},${field(event.client_reference).toUpperCase() || null},${amount},
      ${source},${currency},${field(sender?.name) || null},${last4},${created})
    ON CONFLICT (transaction_id) DO NOTHING`;
  await reconcileDeposit(db, reference);
}

export const unmatchedDeposits = (db: Database) => db`SELECT d.reference,d.amount,d.currency,d.sender_name,d.created
  FROM hq_grey_deposits d WHERE NOT EXISTS (SELECT 1 FROM hq_payments p WHERE p.grey_reference=d.reference)
  ORDER BY d.created DESC LIMIT 200`;

export async function saveTransferProof(db: Database, userId: string, form: FormData) {
  const id = field(form.get("id"));
  const reference = field(form.get("reference")).toUpperCase();
  const last4 = field(form.get("last4"));
  if ((!reference && last4) || (reference && !/^\d{4}$/.test(last4)))
    throw new PaymentError(400, "Provide both the Grey transaction reference and the last four digits of the sending account");
  const file = form.get("receipt");
  let data: string | null = null, mime: string | null = null;
  if (file instanceof File && file.size) {
    if (file.size > 4 * 1024 * 1024) throw new PaymentError(413, "Choose an image under 4 MB");
    const bytes = Buffer.from(await file.arrayBuffer());
    const verdict = inspect(bytes, file.name);
    if (!verdict.ok || !verdict.image) throw new PaymentError(400, "Choose a PNG, JPEG or WebP screenshot");
    data = bytes.toString("base64");
    mime = verdict.mime;
  }
  if (!data && !reference) throw new PaymentError(400, "Choose a screenshot or enter your Grey transfer details");
  const [payment] = await db`UPDATE hq_payments SET receipt=COALESCE(decode(${data},'base64'),receipt),
    receipt_mime=COALESCE(${mime},receipt_mime),claimed_reference=COALESCE(${reference || null},claimed_reference),
    claimed_last4=COALESCE(${last4 || null},claimed_last4)
    WHERE id=${id} AND user_id=${userId} AND method='grey' AND status='pending'
    RETURNING claimed_reference`;
  if (!payment) throw new PaymentError(409, "This transfer is no longer pending");
  if (payment.claimed_reference) await reconcileDeposit(db, payment.claimed_reference);
}
