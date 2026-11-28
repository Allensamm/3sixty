const emailPattern =
  /^[A-Z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i;
const mention =
  /(?:send (?:your |an? )?(?:cv|resume|application|portfolio)|apply (?:via email|by email|at|to)|(?:contact|email|message|reach out to) (?:me|us|the recruiter|our hiring team)|ansökan (?:via|till)|bewerbung (?:an|per e-mail an))[^@<>\n]{0,65}?(?:mailto:)?([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i;
function emailAddress(value: unknown) {
  if (typeof value !== "string") return "";
  const email = value.trim().replace(/^mailto:/i, "");
  if (
    !emailPattern.test(email) ||
    /^(?:no-?reply|privacy|abuse|gdpr|unsubscribe)@/i.test(email)
  )
    return "";
  return "mailto:" + email;
}
export function publishedContact(
  source: string,
  detail: string,
  explicitEmail?: string,
  phone?: string,
) {
  if (source === "freelancer") return "";
  const email =
    emailAddress(explicitEmail) || emailAddress(detail.match(mention)?.[1]);
  if (email) return email;
  const dm = detail.match(
    /(?:message (?:me|us)|contact (?:me|us)|send (?:a |me a )?DM|whatsapp|telegram)[^<>\n]{0,50}?(https:\/\/(?:t\.me\/[a-z0-9_]{5,32}|wa\.me\/[1-9]\d{6,14}))(?=[\s"'<>.,;!?)]|$)/i,
  );
  if (dm) return dm[1];
  const number = phone?.replace(/[\s().-]/g, "");
  return number && /^\+?\d{7,15}$/.test(number) ? "tel:" + number : "";
}
