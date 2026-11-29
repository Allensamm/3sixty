// Transactional email through Resend's REST API. Disabled unless RESEND_API_KEY and MAIL_FROM are set.
export const mailEnabled = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

type Mail = {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  fromName?: string;
  attachment?: { filename: string; content: Buffer };
};
export async function sendMail(m: Mail) {
  if (!mailEnabled()) throw new Error("Email is not configured");
  const from = process.env.MAIL_FROM!;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      from: m.fromName ? `${m.fromName.replace(/[<>"]/g, "")} via 3sixty <${from}>` : `3sixty <${from}>`,
      to: [m.to],
      subject: m.subject,
      text: m.text,
      reply_to: m.replyTo,
      attachments: m.attachment
        ? [{ filename: m.attachment.filename, content: m.attachment.content.toString("base64") }]
        : undefined,
    }),
  });
  if (!r.ok) throw new Error("Email provider returned " + r.status);
}
