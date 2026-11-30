import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronRight, ScanSearch } from "lucide-react";
import { CHECKER, findPage, KIND_LABEL, PAGES, pathOf, titleFor, type Kind } from "@/lib/hq/content";
import { abs, ld, SITE_URL } from "@/lib/hq/site";
import { SiteFooter, SiteHeader } from "../../site-chrome";

// Features, who-it's-for, guides and comparison pages, all built at deploy time from lib/hq/content.ts.
export const dynamicParams = false;
export function generateStaticParams() {
  return PAGES.map((p) => ({ kind: p.kind, slug: p.slug }));
}

type Props = { params: Promise<{ kind: string; slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, slug } = await params;
  const p = findPage(kind as Kind, slug);
  if (!p) return {};
  return {
    title: { absolute: p.metaTitle },
    description: p.description,
    alternates: { canonical: pathOf(p) },
    openGraph: { title: p.metaTitle, description: p.description, url: pathOf(p), type: p.kind === "guides" || p.kind === "compare" ? "article" : "website", images: ["/opengraph-image"] },
  };
}

export default async function ContentPage({ params }: Props) {
  const { kind, slug } = await params;
  const p = findPage(kind as Kind, slug);
  if (!p) notFound();
  const url = abs(pathOf(p));
  const article = p.kind === "guides" || p.kind === "compare";
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": article ? "Article" : "WebPage", "@id": url + "#page", url, name: p.title, headline: p.title, description: p.description,
        dateModified: p.updated, ...(article ? { datePublished: p.updated, author: { "@id": SITE_URL + "/#org" } } : {}),
        publisher: { "@id": SITE_URL + "/#org" }, isPartOf: { "@id": SITE_URL + "/#website" }, inLanguage: "en",
        ...(p.kind === "features" ? { about: { "@id": SITE_URL + "/#app" } } : {}),
      },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "3sixty", item: SITE_URL + "/" },
        { "@type": "ListItem", position: 2, name: KIND_LABEL[p.kind], item: abs("/resources#" + p.kind) },
        { "@type": "ListItem", position: 3, name: p.title, item: url },
      ] },
      ...(p.faqs.length ? [{ "@type": "FAQPage", mainEntity: p.faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] : []),
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(data)} />
      <SiteHeader />
      <main className="hq-land-main hq-doc">
        <div className="hq-wrap hq-doc-wrap">
          <nav className="hq-crumbs" aria-label="Breadcrumb">
            <Link href="/">3sixty</Link><ChevronRight /><Link href={"/resources#" + p.kind}>{KIND_LABEL[p.kind]}</Link>
          </nav>
          <article>
            <h1>{p.title}</h1>
            <p className="hq-doc-meta">Updated {new Date(p.updated).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} · 3sixty</p>
            <div className="hq-doc-answer"><b>The short answer</b><p>{p.answer}</p></div>

            {p.sections.map((s) => (
              <section key={s.h}>
                <h2>{s.h}</h2>
                {s.p?.map((x) => <p key={x}>{x}</p>)}
                {s.list && <ul>{s.list.map((x) => <li key={x}>{x}</li>)}</ul>}
                {s.steps && <ol>{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
              </section>
            ))}

            <aside className="hq-doc-cta">
              <div>
                <b>{p.kind === "guides" ? "Check your CV against a real job" : "See it on your own CV"}</b>
                <p>{p.kind === "guides" ? "Paste your CV and a job description into the free ATS checker. No account needed." : "Upload your CV and get your first matched roles in minutes. 10 days free, no card."}</p>
              </div>
              {p.kind === "guides"
                ? <Link href={CHECKER} className="hq-btn go"><ScanSearch /> Free ATS check</Link>
                : <Link href="/signup" className="hq-btn go">Start free <ArrowRight /></Link>}
            </aside>

            {p.faqs.length > 0 && (
              <section className="hq-doc-faq">
                <h2>Questions</h2>
                {p.faqs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
              </section>
            )}

            <section className="hq-doc-related">
              <h2>Related</h2>
              <div>{p.related.map((r) => <Link key={r} href={r}>{titleFor(r)} <ArrowRight /></Link>)}</div>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
