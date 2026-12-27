"use client";
import { useState, type FormEvent } from "react";
import { Upload } from "lucide-react";

export type PaymentRow = {
  id: string; tier: string; amount: number; reference: string; status: "pending" | "confirmed" | "rejected";
  method: string; receipt_mime: string | null;
  created: number; decided: number | null; note: string;
};

/** Receipt upload for transfers started before card payments replaced them. */
export function BankTransfer({ payment, tier, submit }: {
  payment: PaymentRow; tier: string; submit: (proof: FormData) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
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
      <h2 id="transfer-title">Your ${payment.amount} transfer for {tier}</h2>
      <p>Already sent this transfer (reference {payment.reference})? Upload your screenshot below. For a new payment, choose a plan above and pay by card.</p>
    </header>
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
