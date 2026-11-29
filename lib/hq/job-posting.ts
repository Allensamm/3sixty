import type { Role } from "./types";

// The full job posting, fetched live from the employer's job system (the stored copy
// is trimmed). Returns plain text with one requirement per line where possible, plus
// any requirement sections the job system labels explicitly.
export type Posting = { text: string; sections: { heading: string; lines: string[] }[]; source: "live" | "stored" };
const UA = "3sixty/2.0 (job posting; +https://3sixty.app)";

const html2text = (h: string) =>
  h.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/<\s*(li)[^>]*>/gi, "\n• ").replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/\s*(p|div|h[1-6]|ul|ol|li|tr)\s*>/gi, "\n").replace(/<\s*h[1-6][^>]*>/gi, "\n## ")
    .replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

async function get(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(9000), cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<Record<string, unknown>>;
}

export async function fullPosting(role: Pick<Role, "id" | "detail" | "title">): Promise<Posting> {
  const [ats, slug, ...rest] = role.id.split(":");
  const id = rest.join(":");
  try {
    if (ats === "greenhouse") {
      const d = await get(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${id}`);
      return { text: html2text(String(d.content ?? "")), sections: [], source: "live" };
    }
    if (ats === "lever") {
      const d = await get(`https://api.lever.co/v0/postings/${slug}/${id}`);
      const lists = ((d.lists as { text: string; content: string }[]) ?? []).map((l) => ({ heading: l.text, lines: html2text(l.content).split("\n").map((x) => x.replace(/^•\s*/, "").trim()).filter(Boolean) }));
      const text = [String(d.descriptionPlain ?? ""), ...lists.map((l) => `## ${l.heading}\n${l.lines.map((x) => "• " + x).join("\n")}`), d.additionalPlain ? "## Additional information\n" + String(d.additionalPlain) : ""].join("\n\n");
      return { text, sections: lists, source: "live" };
    }
    if (ats === "ashby") {
      const d = await get(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
      const j = ((d.jobs as { id: string; descriptionHtml?: string; descriptionPlain?: string }[]) ?? []).find((x) => x.id === id);
      if (j) return { text: j.descriptionHtml ? html2text(j.descriptionHtml) : j.descriptionPlain ?? "", sections: [], source: "live" };
    }
    if (ats === "smartrecruiters") {
      const d = await get(`https://api.smartrecruiters.com/v1/companies/${slug}/postings/${id}`);
      const s = ((d.jobAd as { sections?: Record<string, { title?: string; text?: string }> })?.sections) ?? {};
      const parts = ["jobDescription", "qualifications", "additionalInformation"].map((k) => s[k]).filter((x): x is { title?: string; text?: string } => !!x?.text);
      const sections = parts.map((p) => ({ heading: p.title ?? "", lines: html2text(p.text!).split("\n").map((x) => x.replace(/^•\s*/, "").trim()).filter(Boolean) }));
      return { text: parts.map((p) => `## ${p.title ?? ""}\n${html2text(p.text!)}`).join("\n\n"), sections, source: "live" };
    }
    if (ats === "workable") {
      const d = await get(`https://apply.workable.com/api/v2/accounts/${slug}/jobs/${id}`);
      const req = html2text(String(d.requirements ?? ""));
      return { text: [html2text(String(d.description ?? "")), req ? "## Requirements\n" + req : ""].join("\n\n"), sections: req ? [{ heading: "Requirements", lines: req.split("\n").map((x) => x.replace(/^•\s*/, "").trim()).filter(Boolean) }] : [], source: "live" };
    }
  } catch { /* fall through to the stored copy */ }
  return { text: role.detail, sections: [], source: "stored" };
}
