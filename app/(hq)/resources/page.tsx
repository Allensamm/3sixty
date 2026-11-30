import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ScanSearch } from "lucide-react";
import { CHECKER, KIND_LABEL, pagesOf, pathOf, type Kind } from "@/lib/hq/content";
import { abs, ld, SITE_URL } from "@/lib/hq/site";
import { SiteFooter, SiteHeader } from "../site-chrome";

export const metadata: Metadata = {
  title: { absolute: "Job Search & CV Guides, Tools and Comparisons | 3sixty" },
  description: "Free guides to passing ATS, tailoring your CV and applying smarter, plus a free ATS CV checker and honest comparisons of job search tools.",
  alternates: { canonical: "/resources" },
};

const KINDS: Kind[] = ["guides", "features", "for", "compare"];
const INTRO: Record<Kind, string> = {
  guides: "Practical, step-by-step help for every stage of the search.",
  features: "What 3sixty does, and how each part works.",
  for: "How 3sixty fits your situation.",
  compare: "Honest comparisons to help you choose how to search.",
};

export default function Resources() {
  const data = {
    "@context": "https://schema.org", "@type": "CollectionPage", url: abs("/resources"), name: "3sixty guides and resources",
    isPartOf: { "@id": SITE_URL + "/#website" },
    hasPart: KINDS.flatMap((k) => pagesOf(k).map((p) => ({ "@type": "WebPage", name: p.title, url: abs(pathOf(p)) }))),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(data)} />
      <SiteHeader />
      <main className="hq-land-main hq-doc">
        <div className="hq-wrap">
          <span className="hq-kicker">Resources</span>
          <h1 className="hq-h2" style={{ maxWidth: 760 }}>Guides, tools and straight answers for your job search.</h1>
          <Link href={CHECKER} className="hq-doc-tool">
            <ScanSearch />
            <div><b>Free ATS CV checker</b><span>Paste your CV and a job description. See your keyword match, missing requirements and exactly what to fix. No account needed.</span></div>
            <ArrowRight />
          </Link>
          {KINDS.map((k) => (
            <section key={k} id={k} className="hq-doc-hub">
              <h2>{KIND_LABEL[k]}</h2>
              <p className="hq-sub">{INTRO[k]}</p>
              <div className="hq-doc-cards">
                {pagesOf(k).map((p) => (
                  <Link key={p.slug} href={pathOf(p)} className="hq-doc-card">
                    <b>{p.title}</b>
                    <span>{p.description}</span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
