import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CHECKER } from "@/lib/hq/content";
import { abs, ld, SITE_URL } from "@/lib/hq/site";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { AtsTool } from "./ats-tool";

export const metadata: Metadata = {
  title: { absolute: "Free ATS CV Checker: Test Your CV Against a Job | 3sixty" },
  description: "Free ATS CV and resume checker. Paste your CV and a job description to see your keyword match, missing requirements and what to fix. No sign-up.",
  alternates: { canonical: CHECKER },
  openGraph: { title: "Free ATS CV Checker | 3sixty", description: "See how screening software reads your CV for a specific job, and what to fix. Free, no sign-up.", url: CHECKER, images: ["/opengraph-image"] },
};

const FAQ: [string, string][] = [
  ["What does this ATS checker test?", "Five things, in the order screening happens: whether your file can be parsed (contact details, sections, dates), your keyword match against the job description with required skills counted double, stated requirements such as years of experience, degrees, certifications and languages, whether your CV carries the job title, and a recruiter skim for structure, numbers and action-led bullets."],
  ["Is it really free?", "Yes. No account and no card. You can run up to 20 checks an hour."],
  ["Do you keep my CV?", "No. Uploaded files are read in your browser, only the text is sent for the check, and nothing is stored."],
  ["What is a good ATS score?", "75% or more means your CV is likely to be shortlisted for that job, 60–74% is borderline, and below 60% is likely to be filtered out. Keyword match carries the most weight."],
  ["Does it work for resumes as well as CVs?", "Yes. The checks are the same for a US-style resume and a UK/European-style CV."],
  ["Why is my score different for each job?", "Because screening is per job: the keywords and requirements change with every posting. Tailor your CV to each role you really want and check again."],
];

export default function CheckerPage() {
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebApplication", "@id": abs(CHECKER) + "#tool", name: "Free ATS CV Checker", url: abs(CHECKER), applicationCategory: "BusinessApplication", operatingSystem: "Web", isAccessibleForFree: true,
        offers: { "@type": "Offer", price: 0, priceCurrency: "USD" }, publisher: { "@id": SITE_URL + "/#org" },
        description: "Checks a CV or resume against a job description the way applicant tracking systems and recruiters screen it, and lists what to fix." },
      { "@type": "HowTo", name: "How to check your CV against a job description", step: [
        { "@type": "HowToStep", name: "Add your CV", text: "Upload a PDF or Word file (read in your browser) or paste the text." },
        { "@type": "HowToStep", name: "Add the job", text: "Paste the job title and the full job description, including requirements." },
        { "@type": "HowToStep", name: "Run the check", text: "See your score, keyword gaps, missing requirements and fixes in priority order." },
        { "@type": "HowToStep", name: "Fix and re-check", text: "Make the high-priority fixes that are true for you, then check again." },
      ] },
      { "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(data)} />
      <SiteHeader />
      <main className="hq-land-main hq-doc">
        <div className="hq-wrap">
          <span className="hq-kicker">Free tool · no sign-up</span>
          <h1 className="hq-h2" style={{ maxWidth: 820 }}>Free ATS CV checker: see your CV the way screening software does.</h1>
          <p className="hq-sub" style={{ maxWidth: 760 }}>Paste your CV and the job you want. In seconds you’ll see your keyword match, the requirements you’re missing, whether your file parses cleanly, and exactly what to change, in priority order.</p>
          <AtsTool />

          <div className="hq-doc-wrap" style={{ marginTop: 64 }}>
            <section>
              <h2>How the check works</h2>
              <p>Applicant tracking systems (ATS) store applications and let hiring teams search and rank them. This checker follows the same order a real screen does:</p>
              <ol>
                <li><b>Parse.</b> Can the file be read? Are your email, phone, LinkedIn, sections and dates found?</li>
                <li><b>Keywords.</b> What share of the job’s hard skills and tools appear in your CV? Required skills count double.</li>
                <li><b>Requirements.</b> Years of experience, degree, certifications and languages the job states.</li>
                <li><b>Job title.</b> Does your CV carry the title, or a close variant? Recruiters search by title first.</li>
                <li><b>Recruiter skim.</b> A summary, dated roles, numbers, and bullets that start with an action.</li>
              </ol>
              <p>Every finding points to a specific word or line. Read more in <Link href="/guides/how-to-pass-ats">how to get your CV past an ATS</Link> and <Link href="/guides/how-to-find-keywords-for-your-cv">how to find the right keywords</Link>.</p>
            </section>
            <section className="hq-doc-faq">
              <h2>Questions</h2>
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </section>
            <aside className="hq-doc-cta">
              <div><b>Run this check on every role, automatically</b><p>3sixty finds live roles that fit your CV and checks your CV against each one. Real experts fix what’s missing.</p></div>
              <Link href="/signup" className="hq-btn go">Start free <ArrowRight /></Link>
            </aside>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
