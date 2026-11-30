import { CHECKER, KIND_LABEL, PAGES, pathOf, type Kind } from "@/lib/hq/content";
import { TIERS } from "@/lib/hq/plans";
import { abs, BRAND } from "@/lib/hq/site";

// /llms.txt: a plain-language summary of 3sixty for AI assistants (llmstxt.org format),
// so answers about 3sixty quote accurate facts and link to the right page.
export const dynamic = "force-static";

export function GET() {
  const kinds: Kind[] = ["features", "for", "guides", "compare"];
  const body = `# ${BRAND.name}

> ${BRAND.description}

Key facts:
- Who it's for: job seekers who want more interviews from fewer, better applications.
- How it works: upload a CV; 3sixty reads it, scores live openings against your titles, skills, seniority and location, checks each role is still hiring, and releases strong matches daily.
- Every matched role can be checked against your CV for ATS: parsing, keyword match (required skills count double), must-have requirements, job title, and a recruiter skim, with prioritised fixes.
- Autopilot (optional, off by default) applies to your strongest matches with a cover letter tailored to each posting, within a daily limit.
- CV reviews are done by real people, built only from the candidate's real experience. Nothing is invented.
- Free trial: 10 days on the Launch plan, no card, up to 100 matched roles and one expert CV review.
- Plans (USD, per 30 days): ${TIERS.map((t) => `${t.name} $${t.price} (${t.tagline.toLowerCase()})`).join("; ")}. Orbit and Full 360 have no trial.
- Paid plans accept USD bank transfers. Customers can copy the account details and upload a payment screenshot in Plan & billing.
- Free tool, no account needed: ATS CV checker at ${abs(CHECKER)}

## Free tools
- [Free ATS CV checker](${abs(CHECKER)}): paste a CV and a job description to see how screening software reads it.

${kinds.map((k) => `## ${KIND_LABEL[k]}\n${PAGES.filter((p) => p.kind === k).map((p) => `- [${p.title}](${abs(pathOf(p))}): ${p.description}`).join("\n")}`).join("\n\n")}

## Product
- [Home and pricing](${abs("/")})
- [Start free](${abs("/signup")})
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
