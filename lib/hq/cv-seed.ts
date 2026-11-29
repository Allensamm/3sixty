import type { Profile } from "./types";

// Builds a first CV Studio draft (Tiptap JSON) from the profile parsed out of the
// user's uploaded CV, so the reviewer starts from structure, not a blank page.
const text = (t: string) => (t ? [{ type: "text", text: t }] : []);
const p = (t: string) => ({ type: "paragraph", content: text(t) });
const h2 = (t: string) => ({ type: "heading", attrs: { level: 2 }, content: text(t) });
const bullets = (items: string[]) => ({
  type: "bulletList",
  content: (items.length ? items : [""]).map((b) => ({ type: "listItem", content: [p(b)] })),
});

export function seedDoc(profile: Partial<Profile> | null, fallbackName: string, fallbackEmail: string) {
  const pr = profile ?? {};
  const contacts = [pr.email || fallbackEmail, pr.phone, pr.location, ...(pr.links ?? [])].filter(Boolean).join(" | ");
  const content: unknown[] = [
    { type: "cvHeader", attrs: { name: pr.name || fallbackName, headline: pr.headline || (pr.targetTitles ?? [])[0] || "", contacts } },
    h2("Professional Summary"),
    p(pr.summary || ""),
  ];
  if (pr.skills?.length) content.push(h2("Core Competencies"), p(pr.skills.slice(0, 18).join("  •  ")));
  content.push(h2("Professional Experience"));
  for (const e of pr.experience?.length ? pr.experience : [{ title: "", company: "", location: "", start: "", end: "", bullets: [] }]) {
    const dates = [e.start, e.end].filter(Boolean).join(" – ");
    content.push({ type: "cvEntry", attrs: { title: e.title, org: e.company, location: e.location, dates } }, bullets(e.bullets ?? []));
  }
  if (pr.education?.length) {
    content.push(h2("Education"));
    for (const ed of pr.education) content.push({ type: "cvEntry", attrs: { title: ed.degree, org: ed.school, location: "", dates: ed.year } });
  }
  if (pr.certifications?.length) content.push(h2("Certifications"), bullets(pr.certifications));
  return { type: "doc", content };
}

/** Keywords to aim for: the review's target role, the user's target titles and their listed skills. */
export function seedKeywords(profile: Partial<Profile> | null, targetRole: string) {
  const out = new Set<string>();
  if (targetRole) out.add(targetRole);
  (profile?.targetTitles ?? []).slice(0, 4).forEach((t) => out.add(t));
  (profile?.skills ?? []).slice(0, 16).forEach((s) => out.add(s));
  return [...out];
}
