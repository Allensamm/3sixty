"use client";
import { useState, type FormEvent } from "react";
import { Check, Copy, Upload } from "lucide-react";

export type PaymentRow = {
  id: string; tier: string; amount: number; reference: string; status: "pending" | "confirmed" | "rejected";
  method: string; receipt_mime: string | null; claimed_reference: string | null;
  created: number; decided: number | null; note: string;
};

export function BankTransfer({ payment, tier, submit }: {
  payment: PaymentRow; tier: string; submit: (proof: FormData) => Promise<void>;
}) {
  const [copied, setCopied] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [reference, setReference] = useState("");
  const [last4, setLast4] = useState("");
  const hasClaim = !!reference.trim() || !!last4;
  const completeClaim = !!reference.trim() && last4.length === 4;
  const details = [
    ["Account holder", "Join2getherwork Limited"],
    ["Routing number", "101019644"],
    ["Account number", "214131131650"],
    ["Bank", "Lead Bank"],
    ["Account type", "Checking"],
    ["Transfer memo", payment.reference],
    ["Amount (USD)", payment.amount.toFixed(2)],
  ];
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setMessage(label + " copied.");
    } catch { setMessage("Select the value and copy it manually."); }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    data.set("id", payment.id);
    setSaving(true);
    try {
      await submit(data);
      form.reset();
      setFile(null); setReference(""); setLast4("");
      setMessage("Transfer details saved. You can check the status in payment history.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed. Please try again."); }
    finally { setSaving(false); }
  }
  return <section className="hq-panel hq-transfer" aria-labelledby="transfer-title">
    <header><span className="hq-kicker">US bank transfer</span>
      <h2 id="transfer-title">Pay ${payment.amount} for {tier}</h2>
      <p>Send USD to this account and include your transfer memo so we can match your payment.</p>
    </header>
    <dl>{details.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd><span>{value}</span>
        <button type="button" className="hq-icon-btn" aria-label={`Copy ${label.toLowerCase()}`}
          title={`Copy ${label.toLowerCase()}`} onClick={() => copy(label, value)}>
          {copied === label ? <Check /> : <Copy />}
        </button>
      </dd>
    </div>)}</dl>
    <form onSubmit={save}>
      <label className="hq-label" htmlFor="bank-receipt">{payment.receipt_mime ? "Replace payment screenshot" : "Upload payment screenshot"}</label>
      <input className="hq-input" id="bank-receipt" type="file" name="receipt" accept="image/png,image/jpeg,image/webp"
        onChange={e => {
          const next = e.target.files?.[0] ?? null;
          if (next && next.size > 4 * 1024 * 1024) {
            e.target.value = ""; setFile(null); setMessage("Choose an image up to 4 MB.");
          } else { setFile(next); setMessage(""); }
        }} />
      <small>{payment.receipt_mime ? "Screenshot received. " : ""}PNG, JPEG or WebP up to 4 MB. Only the 3sixty payments team can download it.</small>
      <details><summary>Have a Grey transaction reference?</summary>
        <p>If your receipt includes Grey’s reference, these details can match your deposit automatically.</p>
        <label>Grey transaction reference<input className="hq-input" name="reference" value={reference} maxLength={200}
          onChange={e => setReference(e.target.value)} placeholder={payment.claimed_reference || undefined} /></label>
        <label>Last four digits of the sending account<input className="hq-input" name="last4" value={last4}
          inputMode="numeric" maxLength={4} onChange={e => setLast4(e.target.value.replace(/\D/g, ""))} /></label>
      </details>
      <button className="hq-btn primary" disabled={saving || (!file && !completeClaim) || (hasClaim && !completeClaim)}>
        <Upload />{saving ? "Saving…" : "Submit transfer details"}
      </button>
    </form>
    <p role="status" aria-live="polite">{message}</p>
  </section>;
}
