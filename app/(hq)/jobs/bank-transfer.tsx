"use client";
import { useState, type FormEvent } from "react";
import { Check, Copy, Upload } from "lucide-react";

export type PaymentRow = {
  id: string; tier: string; amount: number; reference: string; status: "pending" | "confirmed" | "rejected";
  method: string; receipt_mime: string | null;
  created: number; decided: number | null; note: string;
};

export function BankTransfer({ payment, tier, submit }: {
  payment: PaymentRow; tier: string; submit: (proof: FormData) => Promise<void>;
}) {
  const [copied, setCopied] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const retired = payment.tier === "executive";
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
      setFile(null);
      setMessage("Screenshot uploaded. You can check the status in payment history.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed. Please try again."); }
    finally { setSaving(false); }
  }
  return <section className="hq-panel hq-transfer" aria-labelledby="transfer-title">
    <header><span className="hq-kicker">US bank transfer</span>
      <h2 id="transfer-title">{retired ? "Previous Full 360 transfer" : `Pay $${payment.amount} for ${tier}`}</h2>
      <p>{retired ? "Already sent this transfer? Upload your screenshot below. For a new payment, choose Orbit at $100." : "Send USD to this account and include your transfer memo so we can match your payment."}</p>
    </header>
    {!retired && <dl>{details.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd><span>{value}</span>
        <button type="button" className="hq-icon-btn" aria-label={`Copy ${label.toLowerCase()}`}
          title={`Copy ${label.toLowerCase()}`} onClick={() => copy(label, value)}>
          {copied === label ? <Check /> : <Copy />}
        </button>
      </dd>
    </div>)}</dl>}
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
      <button className="hq-btn primary" disabled={saving || !file}>
        <Upload />{saving ? "Uploading…" : "Upload screenshot"}
      </button>
    </form>
    <p role="status" aria-live="polite">{message}</p>
  </section>;
}
