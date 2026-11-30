import { Fragment } from "react";
import Link from "next/link";
import {
  ArrowRight, BellRing, Check, Clock, FileText, IdCard, Megaphone, MessageSquare, Radar, ScanSearch,
  Send, ShieldCheck, Target, UserCheck, Zap,
} from "lucide-react";
import { getDatabase } from "@/db/postgres";
import { discoveryStats } from "@/lib/hq/discovery";
import { TIERS } from "@/lib/hq/plans";
import { SiteFooter, SiteHeader } from "./site-chrome";
import type { Metadata } from "next";
import { abs, BRAND, ld, SITE_URL } from "@/lib/hq/site";
import Globe from "./globe";
import { HowItWorks, LandingMotion } from "./landing-motion";

export const revalidate = 600;


async function stats() {
  try {
    return await discoveryStats(getDatabase());
  } catch {
    return null;
  }
}
const fmt = (n: number) => n.toLocaleString("en-US");
const CTA = "Get your first 15 roles free";
const MICRO = "No card. 10 days free. Up to 100 roles.";
const Words = ({ text }: { text: string }) => (
  // The space sits between the word boxes: a trailing space inside an inline-block is dropped.
  <>{text.split(" ").map((w, i, all) => <Fragment key={i}><span className="w-wrap"><span className="w">{w}</span></span>{i < all.length - 1 ? " " : ""}</Fragment>)}</>
);

export const metadata: Metadata = {
  title: { absolute: "3sixty: AI Job Search With Real CV Experts | 10 Days Free" },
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
  ["Who works on my CV?", "3sixty’s CV experts: real people, not an AI. You send your CV with the roles you’re targeting, and within 24 hours (12 on Full 360) you get back an ATS-optimized version built from your real experience, with notes on what changed. Nothing is invented."],
  ["When will I see results?", "Matched roles arrive within minutes of uploading your CV, and your reviewed CV within a day. Interviews depend on your field and how many roles you act on. Most people need a few weeks of steady applications. We won’t promise you a job in a week; we’ll make sure you never miss the right openings."],
  ["What if my field is niche?", "During the trial 3sixty widens to good-but-not-perfect fits, and you can add target titles, locations and skills at any time. Every role is re-scored the moment you do."],
  ["Is there a free trial?", "Yes, on Launch: 10 days free with no card, up to 100 matched roles and one expert CV review. Orbit and Full 360 don’t have a trial: they start the day you pay, with everything included from day one."],
  ["How do I pay?", "Choose your plan, copy the US bank details and send a USD transfer with your payment reference. You can upload a screenshot from Plan & billing. Plans run for 30 days, and we remind you before yours ends. Renew whenever you like, and new days are added to the end."],
  ["Is my CV safe?", "Your file is checked for hidden scripts and macros on your own device before it’s uploaded, and again on our side. It’s only shared with an employer when you, or your autopilot rules, choose to apply. You can replace it any time."],
];

export default async function Landing() {
  const s = await stats();
  const openRoles = s?.open_roles && s.open_roles > 1000 ? s.open_roles : null;
  return (
    <>
      <LandingMotion />
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(homeLd(FAQ))} />
      <SiteHeader home />

      <main className="hq-land-main">
        {/* Hero */}
        <section className="hq-hero">
          <div className="hq-wrap hq-hero-grid">
            <div>
              <span className="hq-eyebrow"><b>AI + REAL CV EXPERTS</b> Your 24/7 headhunter</span>
              <h1><Words text="The headhunter that" /> <em><Words text="never clocks off." /></em></h1>
              <p className="lede" data-reveal="0.25">
                3sixty scans the hiring market for you around the clock, matches the roles you’d actually win, applies on your
                behalf, and has 3sixty’s experts rework your CV within 24 hours. You just show up to the interviews.
              </p>
              <div className="actions" data-reveal="0.35">
                <Link href="/signup" className="hq-btn go lg">{CTA} <ArrowRight /></Link>
                <a href="#how" className="hq-btn lg">See how it works</a>
              </div>
              <p className="hq-micro" data-reveal="0.4">{MICRO}</p>
              <div className="hq-proof" data-reveal="0.5">
                <div><b>{openRoles ? fmt(openRoles) : "40k+"}</b><span>open roles tracked</span></div>
                <div><b>24/7</b><span>always scanning</span></div>
                <div><b>24h</b><span>expert CV reviews</span></div>
              </div>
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

        {/* The problem */}
        <section className="hq-section">
          <div className="hq-wrap hq-problem">
            <div data-reveal>
              <span className="hq-kicker">The problem</span>
              <h2 className="hq-h2">Job hunting has become a second full-time job.</h2>
            </div>
            <div className="hq-problem-text" data-stagger>
              <p>Every evening: twelve job boards, the same stale listings, and the sinking feeling that the good roles went to someone who saw them first. <b>The best openings are rarely where you’re looking.</b></p>
              <p>Then you apply, and hear nothing. Not because you’re not good enough, but because your CV never made it past the software that screens it. <b>A great candidate with an unreadable CV is invisible.</b></p>
              <p>Top headhunters solve both problems for executives: they watch the whole market and package candidates so they get the call. <b>3sixty does that for everyone.</b></p>
            </div>
          </div>
        </section>

        {/* The solution: three pillars */}
        <section className="hq-section alt">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">The solution</span>
              <h2 className="hq-h2">Software for the grind. Experts for the judgment.</h2>
              <p className="hq-sub">Three things working for you at once, every day of your search.</p>
            </div>
            <div className="hq-features" data-stagger>
              <div className="hq-feature"><span className="ico"><Radar /></span><h3>The sweep</h3><p>The hiring market, scanned around the clock. You see new roles hours after they’re posted, ranked against your CV, with the reasons shown.</p></div>
              <div className="hq-feature"><span className="ico"><Send /></span><h3>Autopilot</h3><p>Autopilot writes a tailored cover letter for every strong match and applies where the employer takes email. Everywhere else it’s one click. You set the bar and the daily limit.</p></div>
              <div className="hq-feature"><span className="ico"><UserCheck /></span><h3>The CV experts</h3><p>Real people at 3sixty restructure your CV for the roles you want, ATS-safe and outcome-led, and send it back within 24 hours. No AI rewrite, and nothing invented.</p></div>
            </div>
          </div>
        </section>

        {/* How it works: sticky walkthrough */}
        <section className="hq-section" id="how">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">How it works</span>
              <h2 className="hq-h2">From CV to interviews in four steps.</h2>
              <p className="hq-sub">About two minutes of your time to set up. After that, 3sixty works while you sleep.</p>
            </div>
            <HowItWorks />
            <div className="hq-cta-stack" style={{ marginTop: 40 }} data-reveal>
              <Link href="/signup" className="hq-btn go lg">{CTA} <ArrowRight /></Link>
              <span className="hq-micro" style={{ margin: 0 }}>{MICRO}</span>
            </div>
          </div>
        </section>

        {/* The human side */}
        <section className="hq-section alt" id="experts">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">The human side</span>
              <h2 className="hq-h2">Real CV experts, not just another chatbot.</h2>
              <p className="hq-sub">Software finds the roles. People who read CVs for a living make sure yours gets the call.</p>
            </div>
            <div className="hq-features hq-four" data-stagger>
              <div className="hq-feature"><span className="ico"><FileText /></span><h3>Expert CV reviews</h3><p>Your CV restructured for your target roles: format, keywords, outcome-led bullets. Back within 24 hours, or 12 on Full 360.</p></div>
              <div className="hq-feature"><span className="ico"><Target /></span><h3>Tailored for a job</h3><p>Found the one? 3sixty tailors your CV for that specific posting before you apply.</p></div>
              <div className="hq-feature"><span className="ico"><IdCard /></span><h3>LinkedIn review</h3><p>Recruiters search LinkedIn first. We make sure your profile tells the same story as your CV.</p></div>
              <div className="hq-feature"><span className="ico"><MessageSquare /></span><h3>1:1 career call</h3><p>A monthly 30-minute call on Full 360: strategy, salary, and prep notes for every interview you land.</p></div>
            </div>
            <div className="hq-trust" data-reveal>
              <span className="ico"><ShieldCheck /></span>
              <div><b>Your CV stays safe</b><span>Every file is checked for hidden scripts and macros on your own device before it’s uploaded, and again on our side.</span></div>
            </div>
          </div>
        </section>

        {/* First 10 days */}
        <section className="hq-section" id="first-10-days">
          <div className="hq-wrap hq-promise">
            <div data-reveal>
              <span className="hq-kicker">Your first 10 days, free</span>
              <h2 className="hq-h2">Up to 100 roles that fit you, before you pay a cent.</h2>
              <p className="hq-sub">Your first roles arrive minutes after you upload your CV. Then fresh, scored roles land every day, with the strongest flagged for you to act on first.</p>
              <div style={{ marginTop: 30, display: "grid", gap: 10, justifyItems: "start" }}>
                <Link href="/signup" className="hq-btn go lg">{CTA} <ArrowRight /></Link>
                <span className="hq-micro" style={{ margin: 0 }}>{MICRO}</span>
              </div>
            </div>
            <div className="hq-timeline" data-stagger>
              <div className="hq-tl"><span className="hq-mono">MINUTE 1</span><div><b>CV checked and read</b><span>Target titles, skills and seniority set</span></div><strong>✓</strong></div>
              <div className="hq-tl"><span className="hq-mono">MINUTE 2</span><div><b>Your first roles land</b><span>Your best current matches, scored and explained</span></div><strong>15</strong></div>
              <div className="hq-tl"><span className="hq-mono">DAY 1</span><div><b>Expert-reviewed CV back</b><span>One expert review included in your trial</span></div><strong>✓</strong></div>
              <div className="hq-tl"><span className="hq-mono">DAYS 2–9</span><div><b>New roles every day</b><span>Alerts the moment employers post them</span></div><strong>+85</strong></div>
              <div className="hq-tl"><span className="hq-mono">DAY 10</span><div><b>Your pipeline, built</b><span>Applications out, CV sharpened, interviews lined up</span></div><strong>100</strong></div>
            </div>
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
              <h2 className="hq-h2">The whole market, in one feed.</h2>
            </div>
            <div className="hq-stats hq-stats-land" data-stagger>
              <div className="hq-stat"><span><Radar /> Always scanning</span><b>24/7</b><small>new roles reach you within hours</small></div>
              <div className="hq-stat"><span><ScanSearch /> Open roles tracked</span><b>{openRoles ? <span data-count={openRoles}>{fmt(openRoles)}</span> : "40k+"}</b><small>refreshed every few hours</small></div>
              <div className="hq-stat"><span><Clock /> Expert review turnaround</span><b>24h</b><small>12h on Full 360</small></div>
              <div className="hq-stat"><span><Zap /> Your setup time</span><b>~2 min</b><small>upload a CV and you’re live</small></div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section className="hq-section alt" id="pricing">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">Pricing</span>
              <h2 className="hq-h2">Try Launch free. Go further when you’re ready.</h2>
              <p className="hq-sub">Launch comes with a 10-day free trial, no card needed: up to 100 matched roles and one expert CV review. Orbit and Full 360 start the day you join. Pay by bank transfer and renew when you like.</p>
            </div>
            <div className="hq-pricing hq-pricing-3" data-stagger>
              {TIERS.map((t) => (
                <div key={t.id} className={"hq-plan" + (t.featured ? " featured" : "")}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3>{t.name}</h3>{t.featured && <span className="hq-chip violet">Most popular</span>}
                  </div>
                  <p style={{ color: "var(--muted)", margin: 0, fontSize: 14.5 }}>{t.tagline}</p>
                  <div className="price">${t.price} <small>/ month</small></div>
                  <ul>{t.benefits.map((b) => <li key={b}><Check />{b}</li>)}</ul>
                  {t.id === "hunter" ? (
                    <Link href="/signup" className="hq-btn">Start 10 days free</Link>
                  ) : (
                    <Link href={"/signup?next=" + encodeURIComponent(`/jobs?view=billing&plan=${t.id}`)} className={"hq-btn" + (t.featured ? " go" : "")}>Get {t.name}</Link>
                  )}
                  <small className="hq-plan-note">{t.id === "hunter" ? "10 days free, no card. Then $50 / month." : "Starts today. No free trial."}</small>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="hq-section" id="faq">
          <div className="hq-wrap">
            <div data-reveal><span className="hq-kicker">Questions</span><h2 className="hq-h2">Straight answers.</h2></div>
            <div className="hq-faq" data-stagger>
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section className="hq-final">
          <div className="hq-wrap" style={{ position: "relative" }} data-reveal>
            <span className="hq-kicker">Your next role is already posted</span>
            <h2 className="hq-h2">Let 3sixty find it tonight.</h2>
            <p className="hq-sub" style={{ margin: "0 auto 30px" }}>Two minutes to set up. Up to 100 roles in 10 days. 3sixty on your CV.</p>
            <Link href="/signup" className="hq-btn go lg">{CTA} <ArrowRight /></Link>
            <p className="hq-micro">{MICRO}</p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
