import { Fragment } from "react";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import { currentUser } from "@/lib/hq/auth";
import {
  ArrowRight, BellRing, Check, Clock, FileText, IdCard, Megaphone, Radar, ScanSearch,
  Send, ShieldCheck, Target, UserCheck, Zap,
} from "lucide-react";
import { getDatabase } from "@/db/postgres";
import { discoveryStats } from "@/lib/hq/discovery";
import { TIERS } from "@/lib/hq/plans";
import { SiteFooter, SiteHeader } from "./site-chrome";
import type { Metadata } from "next";
import { abs, BRAND, ld, SITE_URL } from "@/lib/hq/site";
import Globe from "./globe";
import "./homepage.css";
import { HowItWorks, LandingMotion } from "./landing-motion";

export const dynamic = "force-dynamic";

const cachedStats = unstable_cache(() => discoveryStats(getDatabase()), ["homepage-discovery-stats"], { revalidate: 600 });


async function stats() {
  try {
    return await cachedStats();
  } catch {
    return null;
  }
}
const fmt = (n: number) => n.toLocaleString("en-US");
const CTA = "Start my 3-day free trial";
const MICRO = "No card needed. Your first scan looks for up to 15 matching roles.";
const Words = ({ text }: { text: string }) => (
  // The space sits between the word boxes: a trailing space inside an inline-block is dropped.
  <>{text.split(" ").map((w, i, all) => <Fragment key={i}><span className="w-wrap"><span className="w">{w}</span></span>{i < all.length - 1 ? " " : ""}</Fragment>)}</>
);

export const metadata: Metadata = {
  title: { absolute: "3sixty: AI Job Search With Real CV Experts | 3 Days Free" },
  description: "Upload your CV: 3sixty finds live roles that fit, checks your CV against each for ATS, applies with tailored cover letters, and real experts rewrite your CV.",
  alternates: { canonical: "/" },
};

/** Structured data: who we are, the product and its prices, and the FAQ (for search and answer engines). */
function homeLd(faq: [string, string][]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": SITE_URL + "/#org", name: BRAND.name, url: SITE_URL, logo: abs(BRAND.logo), description: BRAND.description },
      { "@type": "WebSite", "@id": SITE_URL + "/#website", url: SITE_URL, name: BRAND.name, publisher: { "@id": SITE_URL + "/#org" }, inLanguage: "en" },
      {
        "@type": "SoftwareApplication", "@id": SITE_URL + "/#app", name: BRAND.name, url: SITE_URL, applicationCategory: "BusinessApplication", applicationSubCategory: "Job search",
        operatingSystem: "Web", description: BRAND.description, publisher: { "@id": SITE_URL + "/#org" },
        featureList: ["AI job matching from your CV", "ATS CV check against each job", "Auto-apply with tailored cover letters", "Expert CV reviews by real people", "LinkedIn profile review", "Interview preparation notes"],
        offers: TIERS.map((t) => ({ "@type": "Offer", name: t.name, price: t.price, priceCurrency: "USD", url: abs("/#pricing"), description: t.tagline,
          priceSpecification: { "@type": "UnitPriceSpecification", price: t.price, priceCurrency: "USD", billingDuration: "P30D", unitText: "month" } })),
      },
      { "@type": "FAQPage", "@id": SITE_URL + "/#faq", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  };
}

const FAQ: [string, string][] = [
  ["Are these real jobs?", "Yes. Every role is a live opening posted by the employer, and each one links to the original posting so you always apply in the right place. Closed roles drop out automatically."],
  ["Does it really apply for me?", "Yes, within limits you set. When a posting accepts applications by email, 3sixty sends your tailored cover letter and CV, and replies come straight to you. When an employer requires their own form, everything is prepared and you submit in one click. Autopilot is off until you switch it on."],
  ["Who works on my CV?", "3sixty’s CV experts: real people, not an AI. You send your CV with the roles you’re targeting, and within 48 hours on Launch or 12 hours on Orbit you get back an ATS-optimized version built from your real experience, with notes on what changed. Nothing is invented."],
  ["When will I see results?", "Your first scan starts after you upload your CV. Expert reviews take up to 48 hours on Launch or 12 hours on Orbit. Interviews depend on your field and how many roles you act on. Most people need a few weeks of steady applications. We won’t promise you a job in a week; we’ll make sure you never miss the right openings."],
  ["What if my field is niche?", "During the trial 3sixty widens to good-but-not-perfect fits, and you can add target titles, locations and skills at any time. Every role is re-scored the moment you do."],
  ["Is there a free trial?", "Yes, on Launch: 3 days free with no card, ongoing job matching and one expert CV review. Orbit starts the day you pay, with everything included from day one."],
  ["How do I pay?", "By card. Choose your plan and pay on a secure checkout page run by Bachs. Your plan starts as soon as the payment is confirmed. Plans run for 30 days and don’t renew automatically: we remind you before yours ends, and you renew whenever you like."],
  ["Is my CV safe?", "Your file is checked for hidden scripts and macros on your own device before it’s uploaded, and again on our side. It’s only shared with an employer when you, or your autopilot rules, choose to apply. You can replace it any time."],
];

export default async function Landing() {
  const [s, user] = await Promise.all([
    stats(),
    process.env.DATABASE_URL ? currentUser(getDatabase()).catch(() => null) : null,
  ]);
  const signedIn = Boolean(user);
  const actionHref = signedIn ? "/jobs" : "/signup";
  const actionLabel = signedIn ? "Open my workspace" : CTA;
  const openRoles = s?.open_roles && s.open_roles > 1000 ? s.open_roles : null;
  return (
    <>
      <LandingMotion />
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(homeLd(FAQ))} />
      <SiteHeader home signedIn={signedIn} />

      <main className="hq-land-main">
        {/* Hero */}
        <section className="hq-hero">
          <div className="hq-wrap hq-hero-grid">
            <div>
              <p className="home-overline">Job matching &amp; expert CV reviews</p>
              <h1><Words text="Spend less time searching." /> <em><Words text="Find roles that fit." /></em></h1>
              <p className="lede">Upload your CV to get a shortlist of open roles that match your experience, see why each one fits, and prepare your next application.</p>
              <div className="actions" data-reveal="0.35">
                <Link href={actionHref} className="hq-btn go lg">{actionLabel} <ArrowRight /></Link>
                <a href="#how" className="hq-btn lg">See how it works</a>
              </div>
              <p className="hq-micro" data-reveal="0.4">{MICRO}</p>
            </div>
            <div className="hq-hero-visual">
              <Globe />
              <div className="hq-console" aria-label="Example of 3sixty at work">
                <div className="hq-console-head"><span className="hq-dot" /> 3sixty, right now<span className="hq-mono">EXAMPLE</span></div>
                {[
                  { i: <ScanSearch />, c: "var(--mint)", t: "Market scan complete", d: "212 new roles since this morning", w: "now" },
                  { i: <Target />, c: "var(--gold)", t: "Strong match · 94%", d: "Senior Product Designer at a Series B fintech", w: "2m" },
                  { i: <Send />, c: "var(--sky)", t: "Application sent", d: "Tailored cover letter + CV to the hiring team", w: "4m" },
                  { i: <UserCheck />, c: "var(--coral)", t: "Your reviewed CV is back", d: "ATS-optimized by 3sixty in 19 hours", w: "1h" },
                ].map((x, n) => (
                  <div className="hq-feed-line" key={x.t} style={{ animationDelay: 0.6 + n * 0.15 + "s" }}>
                    <span className="ico" style={{ color: x.c }}>{x.i}</span>
                    <div><b>{x.t}</b><span>{x.d}</span></div>
                    <time>{x.w}</time>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* How it works: sticky walkthrough */}
        <section className="hq-section" id="how">
          <div className="hq-wrap">
            <div data-reveal>
              <h2 className="hq-h2">How your search works</h2>
              <p className="hq-sub">Set your preferences once. You decide which roles to pursue and whether to enable automatic applications.</p>
            </div>
            <HowItWorks />
            <div className="hq-cta-stack" style={{ marginTop: 40 }} data-reveal>
              <Link href={actionHref} className="hq-btn go lg">{actionLabel} <ArrowRight /></Link>
              <span className="hq-micro" style={{ margin: 0 }}>{MICRO}</span>
            </div>
          </div>
        </section>

        {/* The human side */}
        <section className="hq-section alt" id="experts">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">The human side</span>
              <h2 className="hq-h2">A second pair of eyes on your CV</h2>
              <p className="hq-sub">Request feedback from a reviewer who can help you explain your experience for the roles you want.</p>
            </div>
            <div className="hq-features" data-stagger>
              <div className="hq-feature"><span className="ico"><FileText /></span><h3>Expert CV reviews</h3><p>Your CV restructured for your target roles: format, keywords, outcome-led bullets. Back within 48 hours on Launch or 12 on Orbit.</p></div>
              <div className="hq-feature"><span className="ico"><Target /></span><h3>Tailored for a job</h3><p>Found the one? 3sixty tailors your CV for that specific posting before you apply.</p></div>
              <div className="hq-feature"><span className="ico"><IdCard /></span><h3>LinkedIn review</h3><p>Recruiters search LinkedIn first. We make sure your profile tells the same story as your CV.</p></div>
            </div>
            <div className="hq-trust" data-reveal>
              <span className="ico"><ShieldCheck /></span>
              <div><b>Your CV stays safe</b><span>Every file is checked for hidden scripts and macros on your own device before it’s uploaded, and again on our side.</span></div>
            </div>
          </div>
        </section>

        {/* First 3 days */}
        <section className="hq-section" id="first-3-days">
          <div className="hq-wrap hq-promise">
            <div data-reveal>
              <span className="hq-kicker">Your first 3 days, free</span>
              <h2 className="hq-h2">What’s included in your trial?</h2>
              <p className="hq-sub">Try Launch for three days with your own CV. You can see how closely the roles match before choosing a paid plan.</p>
              <Link href={actionHref} className="hq-btn go lg home-trial-action">{actionLabel} <ArrowRight /></Link>
            </div>
            <dl className="home-trial-list">
              <div><dt>First scan</dt><dd>Up to 15 initial matches, depending on the open roles that fit your experience.</dd></div>
              <div><dt>During the trial</dt><dd>New matches as the agent checks openings. Each role includes the reasons it fits.</dd></div>
              <div><dt>Expert review</dt><dd>One CV review included. Request it from your workspace.</dd></div>
            </dl>
          </div>
        </section>

        {/* Freelancers */}
        <section className="hq-section alt">
          <div className="hq-wrap hq-free">
            <div data-reveal>
              <span className="hq-kicker">Freelance too?</span>
              <h2 className="hq-h2">Find people asking for exactly what you do.</h2>
              <p className="hq-sub">Tell 3sixty the services you offer. It watches public posts for people asking for them (“looking for a brand designer…”) and alerts you with a link, so you can reply first.</p>
            </div>
            <div className="hq-console" data-reveal="0.15">
              <div className="hq-console-head"><Megaphone style={{ width: 16, color: "var(--violet)" }} /> Service signals<span className="hq-mono">EXAMPLE</span></div>
              {[
                ["“Looking for a brand designer for our launch next month. Any recommendations?”", "Public post · 12m"],
                ["“We need help rebuilding our Squarespace site before Black Friday.”", "Public post · 1h"],
              ].map(([q, m]) => (
                <div className="hq-feed-line" key={q}><span className="ico" style={{ color: "var(--violet)" }}><BellRing /></span><div><b style={{ fontWeight: 500 }}>{q}</b><span>{m}</span></div><time>new</time></div>
              ))}
            </div>
          </div>
        </section>

        {/* Coverage: real numbers, no invented testimonials */}
        <section className="hq-section">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">Coverage</span>
              <h2 className="hq-h2">Search coverage and timing</h2>
            </div>
            <div className="hq-stats hq-stats-land" data-stagger>
              <div className="hq-stat"><span><Radar /> Always scanning</span><b>24/7</b><small>scheduled market scans</small></div>
              <div className="hq-stat"><span><ScanSearch /> Open roles tracked</span><b>{openRoles ? <span data-count={openRoles}>{fmt(openRoles)}</span> : "—"}</b><small>across the boards we monitor</small></div>
              <div className="hq-stat"><span><Clock /> Expert review turnaround</span><b>48h</b><small>12h on Orbit</small></div>
              <div className="hq-stat"><span><Zap /> Your setup time</span><b>~2 min</b><small>upload a CV and you’re live</small></div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section className="hq-section alt" id="pricing">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">Pricing</span>
              <h2 className="hq-h2">Choose your plan</h2>
              <p className="hq-sub">Launch includes a three-day trial. Orbit starts when your payment is confirmed. Both plans run for 30 days. Pay by card and renew when you choose.</p>
            </div>
            <div className="hq-pricing" data-stagger>
              {TIERS.map((t) => (
                <div key={t.id} className={"hq-plan" + (t.featured ? " featured" : "")}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3>{t.name}</h3>
                  </div>
                  <p style={{ color: "var(--muted)", margin: 0, fontSize: 14.5 }}>{t.tagline}</p>
                  <div className="price">${t.price} <small>/ month</small></div>
                  <ul>{t.benefits.map((b) => <li key={b}><Check />{b}</li>)}</ul>
                  {t.id === "hunter" ? (
                    <Link href={signedIn ? "/jobs?view=billing" : "/signup"} className="hq-btn">{signedIn ? "View plan and billing" : "Start 3 days free"}</Link>
                  ) : (
                    <Link href={signedIn ? `/jobs?view=billing&plan=${t.id}` : "/signup?next=" + encodeURIComponent(`/jobs?view=billing&plan=${t.id}`)} className={"hq-btn" + (t.featured ? " go" : "")}>Get {t.name}</Link>
                  )}
                  <small className="hq-plan-note">{t.id === "hunter" ? `3 days free, no card. Then $${t.price} / month.` : "Starts today. No free trial."}</small>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="hq-section" id="faq">
          <div className="hq-wrap">
            <div data-reveal><h2 className="hq-h2">Frequently asked questions</h2></div>
            <div className="hq-faq" data-stagger>
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section className="hq-final">
          <div className="hq-wrap" style={{ position: "relative" }} data-reveal>

            <h2 className="hq-h2">Ready to see your matches?</h2>
            <p className="hq-sub" style={{ margin: "0 auto 30px" }}>Start with your CV and the kind of work you want.</p>
            <Link href={actionHref} className="hq-btn go lg">{actionLabel} <ArrowRight /></Link>
            <p className="hq-micro">{MICRO}</p>
          </div>
        </section>
      </main>

      <SiteFooter signedIn={signedIn} />
    </>
  );
}
