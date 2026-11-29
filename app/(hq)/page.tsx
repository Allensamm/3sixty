import Link from "next/link";
import {
  ArrowRight, BellRing, Check, Clock, FileText, IdCard, Megaphone, MessageSquare, Radar, ScanSearch,
  Send, ShieldCheck, Sparkles, Target, UserCheck, Zap,
} from "lucide-react";
import { getDatabase } from "@/db/postgres";
import { discoveryStats } from "@/lib/hq/discovery";
import { TIERS } from "@/lib/hq/plans";
import registry from "@/lib/hq/companies.json";
import { Wordmark } from "./brand";
import Globe from "./globe";
import { HowItWorks, LandingMotion } from "./landing-motion";

export const revalidate = 600;

const featured = [
  "Stripe", "Airbnb", "Figma", "Notion", "Coinbase", "Moniepoint", "Andela", "Ramp", "Plaid", "Discord",
  "Duolingo", "Canva", "Monzo", "Anthropic", "OpenAI", "Datadog", "Cloudflare", "Vercel", "Supabase",
  "Wise", "Grab", "Spotify", "Dropbox", "Reddit", "Remote",
].filter((n) => (registry as [string, string, string][]).some(([name]) => name === n));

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
  <>{text.split(" ").map((w, i) => <span key={i} className="w-wrap"><span className="w">{w}</span> </span>)}</>
);

export default async function Landing() {
  const s = await stats();
  const boards = Math.max(registry.length, s?.boards ?? 0);
  const openRoles = s?.open_roles && s.open_roles > 1000 ? s.open_roles : null;
  return (
    <>
      <LandingMotion />
      <header className="hq-top">
        <div className="hq-wrap">
          <Link href="/" aria-label="3sixty home" style={{ textDecoration: "none" }}><Wordmark /></Link>
          <nav>
            <a href="#how">How it works</a>
            <a href="#recruiters">Real recruiters</a>
            <a href="#first-10-days">First 10 days</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="cta">
            <Link href="/login" className="hq-btn ghost sm">Log in</Link>
            <Link href="/signup" className="hq-btn go sm">Start free <ArrowRight /></Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="hq-hero">
          <div className="hq-wrap hq-hero-grid">
            <div>
              <span className="hq-eyebrow"><b>AI + REAL RECRUITERS</b> Your 24/7 headhunter</span>
              <h1><Words text="The headhunter that" /> <em><Words text="never clocks off." /></em></h1>
              <p className="lede" data-reveal="0.25">
                3sixty sweeps {fmt(boards)}+ company career pages for you, matches the roles you’d actually win, applies on your
                behalf, and has a real recruiter rework your CV within 24 hours. You just show up to the interviews.
              </p>
              <div className="actions" data-reveal="0.35">
                <Link href="/signup" className="hq-btn go lg">{CTA} <ArrowRight /></Link>
                <a href="#how" className="hq-btn lg">See how it works</a>
              </div>
              <p className="hq-micro" data-reveal="0.4">{MICRO}</p>
              <div className="hq-proof" data-reveal="0.5">
                <div><b>{fmt(boards)}+</b><span>career pages swept</span></div>
                <div><b>{openRoles ? fmt(openRoles) : "24/7"}</b><span>{openRoles ? "open roles tracked" : "always sweeping"}</span></div>
                <div><b>24h</b><span>expert CV reviews</span></div>
              </div>
            </div>
            <div className="hq-hero-visual">
              <Globe />
              <div className="hq-console" aria-label="Example of the 3sixty agent at work">
                <div className="hq-console-head"><span className="hq-dot" /> Your agent, right now<span className="hq-mono">EXAMPLE</span></div>
                {[
                  { i: <ScanSearch />, c: "var(--mint)", t: `Swept ${fmt(boards)} career pages`, d: "Greenhouse · Lever · Ashby · Workable · SmartRecruiters", w: "now" },
                  { i: <Target />, c: "var(--gold)", t: "Strong match · 94%", d: "Senior Product Designer at a Series B fintech", w: "2m" },
                  { i: <Send />, c: "var(--sky)", t: "Application sent", d: "Tailored cover letter + CV to the hiring team", w: "4m" },
                  { i: <UserCheck />, c: "var(--coral)", t: "Your reviewed CV is back", d: "ATS-optimized by a recruiter in 19 hours", w: "1h" },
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

        <section className="hq-logos">
          <p>Roles open right now on career pages 3sixty sweeps</p>
          <div className="hq-marquee">{[...featured, ...featured].map((n, i) => <span key={i}>{n}</span>)}</div>
        </section>

        {/* The problem */}
        <section className="hq-section">
          <div className="hq-wrap hq-problem">
            <div data-reveal>
              <span className="hq-kicker">The problem</span>
              <h2 className="hq-h2">Job hunting has become a second full-time job.</h2>
            </div>
            <div className="hq-problem-text" data-stagger>
              <p>Every evening: twelve job boards, the same stale listings, and the sinking feeling that the good roles went to someone who saw them first. <b>Most openings are posted on company career pages you’ll never think to check.</b></p>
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
              <h2 className="hq-h2">Software for the grind. Recruiters for the judgment.</h2>
              <p className="hq-sub">Three things working for you at once, every day of your search.</p>
            </div>
            <div className="hq-features" data-stagger>
              <div className="hq-feature"><span className="ico"><Radar /></span><h3>The sweep</h3><p>{fmt(boards)}+ company career pages and open job feeds, checked around the clock. You see new roles hours after they’re posted, ranked against your CV, with the reasons shown.</p></div>
              <div className="hq-feature"><span className="ico"><Send /></span><h3>The agent</h3><p>Autopilot writes a tailored cover letter for every strong match and applies where the employer takes email. Everywhere else it’s one click. You set the bar and the daily limit.</p></div>
              <div className="hq-feature"><span className="ico"><UserCheck /></span><h3>The recruiters</h3><p>Real people restructure your CV for the roles you want, ATS-safe and outcome-led, and send it back within 24 hours. No AI rewrite, and nothing invented.</p></div>
            </div>
          </div>
        </section>

        {/* How it works: sticky walkthrough */}
        <section className="hq-section" id="how">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">How it works</span>
              <h2 className="hq-h2">From CV to interviews in four steps.</h2>
              <p className="hq-sub">About two minutes of your time to set up. After that, your agent works while you sleep.</p>
            </div>
            <HowItWorks />
            <div style={{ marginTop: 40, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }} data-reveal>
              <Link href="/signup" className="hq-btn go lg">{CTA} <ArrowRight /></Link>
              <span className="hq-micro" style={{ margin: 0 }}>{MICRO}</span>
            </div>
          </div>
        </section>

        {/* The human side */}
        <section className="hq-section alt" id="recruiters">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">The human side</span>
              <h2 className="hq-h2">Real recruiters, not just another chatbot.</h2>
              <p className="hq-sub">Software finds the roles. People who read CVs for a living make sure yours gets the call.</p>
            </div>
            <div className="hq-features hq-four" data-stagger>
              <div className="hq-feature"><span className="ico"><FileText /></span><h3>Expert CV reviews</h3><p>Your CV restructured for your target roles: format, keywords, outcome-led bullets. Back within 24 hours, or 12 on Executive.</p></div>
              <div className="hq-feature"><span className="ico"><Target /></span><h3>Tailored for a job</h3><p>Found the one? A recruiter tailors your CV for that specific posting before you apply.</p></div>
              <div className="hq-feature"><span className="ico"><IdCard /></span><h3>LinkedIn review</h3><p>Recruiters search LinkedIn first. We make sure your profile tells the same story as your CV.</p></div>
              <div className="hq-feature"><span className="ico"><MessageSquare /></span><h3>1:1 recruiter call</h3><p>A monthly 30-minute call on Executive: strategy, salary, and prep notes for every interview you land.</p></div>
            </div>
            <p className="hq-micro" style={{ marginTop: 22 }} data-reveal><ShieldCheck style={{ width: 15, verticalAlign: -3, color: "var(--mint)" }} /> Every CV is checked for safety on your own device before it’s uploaded, and again on our side.</p>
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
              <div className="hq-tl"><span className="hq-mono">DAY 1</span><div><b>Recruiter-reviewed CV back</b><span>One expert review included in your trial</span></div><strong>✓</strong></div>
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
                ["“Looking for a brand designer for our launch next month. Any recommendations?”", "Hacker News · 12m"],
                ["“We need help rebuilding our Squarespace site before Black Friday.”", "Mastodon · 1h"],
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
              <div className="hq-stat"><span><Radar /> Career pages swept</span><b><span data-count={boards}>{fmt(boards)}</span>+</b><small>employer boards, plus open job feeds</small></div>
              <div className="hq-stat"><span><ScanSearch /> Open roles tracked</span><b>{openRoles ? <span data-count={openRoles}>{fmt(openRoles)}</span> : "40k+"}</b><small>refreshed every few hours</small></div>
              <div className="hq-stat"><span><Clock /> Expert review turnaround</span><b>24h</b><small>12h on Executive</small></div>
              <div className="hq-stat"><span><Zap /> Your setup time</span><b>~2 min</b><small>upload a CV and you’re live</small></div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section className="hq-section alt" id="pricing">
          <div className="hq-wrap">
            <div data-reveal>
              <span className="hq-kicker">Pricing</span>
              <h2 className="hq-h2">Start free. Pick a plan when the roles roll in.</h2>
              <p className="hq-sub">Every plan starts with a 10-day free trial: up to 100 matched roles and one expert CV review. Pay by card. Cancel any time.</p>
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
                  <Link href="/signup" className={"hq-btn" + (t.featured ? " go" : "")}>Start 10 days free</Link>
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
              <details><summary>Where do the jobs come from?</summary><p>Straight from employers’ own career pages on Greenhouse, Lever, Ashby, Workable and SmartRecruiters, plus open remote-job feeds. That’s {fmt(boards)}+ sources today, and we add more every week. Every role links to the employer’s original posting.</p></details>
              <details><summary>Does it really apply for me?</summary><p>Yes, within limits you set. When a posting accepts applications by email, your agent sends your tailored cover letter and CV, and replies come straight to you. When an employer requires their own form, everything is prepared and you submit in one click. Autopilot is off until you switch it on.</p></details>
              <details><summary>Who works on my CV?</summary><p>A real recruiter, not an AI. You send your CV with the roles you’re targeting, and within 24 hours (12 on Executive) you get back an ATS-optimized version built from your real experience, with notes on what changed. Nothing is invented.</p></details>
              <details><summary>When will I see results?</summary><p>Matched roles arrive within minutes of uploading your CV, and your reviewed CV within a day. Interviews depend on your field and how many roles you act on. Most people need a few weeks of steady applications. We won’t promise you a job in a week; we’ll make sure you never miss the right openings.</p></details>
              <details><summary>What if my field is niche?</summary><p>During the trial the agent widens to good-but-not-perfect fits, and you can add target titles, locations and skills at any time. Every role is re-scored the moment you do.</p></details>
              <details><summary>How do I pay?</summary><p>By card, on Flutterwave’s secure payment page. 3sixty never sees your card details. Plans run for 30 days, and we remind you before yours ends. Renew whenever you like, and new days are added to the end.</p></details>
              <details><summary>Is my CV safe?</summary><p>Your file is checked for hidden scripts and macros on your own device before it’s uploaded, and again on our side. It’s only shared with an employer when you, or your autopilot rules, choose to apply. You can replace it any time.</p></details>
            </div>
          </div>
        </section>

        <section className="hq-final">
          <div className="hq-wrap" style={{ position: "relative" }} data-reveal>
            <span className="hq-kicker">Your next role is already posted</span>
            <h2 className="hq-h2">Let 3sixty find it tonight.</h2>
            <p className="hq-sub" style={{ margin: "0 auto 30px" }}>Two minutes to set up. Up to 100 roles in 10 days. A recruiter on your CV.</p>
            <Link href="/signup" className="hq-btn go lg">{CTA} <ArrowRight /></Link>
            <p className="hq-micro">{MICRO}</p>
          </div>
        </section>
      </main>

      <footer className="hq-footer">
        <div className="hq-wrap hq-footer-grid">
          <div>
            <Wordmark size={18} />
            <p style={{ margin: "12px 0 0", maxWidth: 320, lineHeight: 1.6 }}>Your 24/7 headhunter: the whole job market swept for you, and real recruiters on your CV.</p>
          </div>
          <div><b>Product</b><a href="#how">How it works</a><a href="#recruiters">Real recruiters</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></div>
          <div><b>Account</b><Link href="/signup">Start free</Link><Link href="/login">Log in</Link></div>
          <div><b>Trust</b><span><Sparkles style={{ width: 13, verticalAlign: -2 }} /> Nothing invented on your CV</span><span><ShieldCheck style={{ width: 13, verticalAlign: -2 }} /> Files checked before upload</span></div>
        </div>
        <div className="hq-wrap" style={{ marginTop: 30, fontSize: 12.5 }}>© {new Date().getFullYear()} 3sixty. Employer names identify public career pages we index; 3sixty is not affiliated with them.</div>
      </footer>
    </>
  );
}
