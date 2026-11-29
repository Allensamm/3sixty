import Link from "next/link";
import {
  ArrowRight, BellRing, Check, FileText, Megaphone,
  Radar, ScanSearch, Send, ShieldCheck, Sparkles, Target, Zap,
} from "lucide-react";
import { getDatabase } from "@/db/postgres";
import { discoveryStats } from "@/lib/hq/discovery";
import registry from "@/lib/hq/companies.json";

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

export default async function Landing() {
  const s = await stats();
  const boards = Math.max(registry.length, s?.boards ?? 0);
  const openRoles = s?.open_roles && s.open_roles > 1000 ? s.open_roles : null;
  return (
    <>
      <header className="hq-top">
        <div className="hq-wrap">
          <Link href="/" className="hq-logo"><img src="/favicon.svg" alt="" />3sixty</Link>
          <nav>
            <a href="#how">How it works</a>
            <a href="#agent">The agent</a>
            <a href="#trial">Free trial</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="cta">
            <Link href="/login" className="hq-btn ghost sm">Sign in</Link>
            <Link href="/signup" className="hq-btn primary sm">Start free</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="hq-hero">
          <div className="hq-wrap hq-hero-grid">
            <div>
              <span className="hq-eyebrow"><b>NEW</b> Your agent is hiring-season ready</span>
              <h1>The headhunter that <em>never clocks off.</em></h1>
              <p className="lede">
                Upload your CV once. 3sixty watches {fmt(boards)}+ company career pages around the clock, finds the
                roles you’d actually win, has a real recruiter rework your CV within 24 hours, and applies for you.
                You just show up to the interviews.
              </p>
              <div className="actions">
                <Link href="/signup" className="hq-btn primary lg">Start your 10-day free trial <ArrowRight /></Link>
                <a href="#how" className="hq-btn lg">See how it works</a>
              </div>
              <div className="fine">
                <span><Check /> No card required</span>
                <span><Check /> Up to 100 matched roles in 10 days</span>
                <span><Check /> Cancel anytime</span>
              </div>
            </div>
            <div className="hq-console" aria-label="Example of the 3sixty agent at work">
              <div className="hq-console-head"><span className="hq-dot" /> Agent activity <span className="hq-mono">LIVE PREVIEW</span></div>
              {[
                { i: <ScanSearch />, c: "var(--mint)", t: `Scanned ${fmt(boards)} career pages`, d: "Greenhouse, Lever, Ashby, Workable, SmartRecruiters", w: "now" },
                { i: <Target />, c: "var(--gold)", t: "Strong match · 94%", d: "Senior Product Designer at a Series B fintech", w: "2m" },
                { i: <FileText />, c: "var(--coral)", t: "Your reviewed CV is back", d: "ATS-optimized by a recruiter · 19 hours", w: "3m" },
                { i: <Send />, c: "var(--sky)", t: "Application sent", d: "Cover letter + CV emailed to the hiring team", w: "4m" },
                { i: <Megaphone />, c: "var(--violet)", t: "Someone needs your service", d: "“Looking for a brand designer for our launch…”", w: "11m" },
              ].map((x, n) => (
                <div className="hq-feed-line" key={x.t} style={{ animationDelay: n * 0.12 + "s" }}>
                  <span className="ico" style={{ color: x.c }}>{x.i}</span>
                  <div><b>{x.t}</b><span>{x.d}</span></div>
                  <time>{x.w}</time>
                </div>
              ))}
              <div className="hq-console-foot">
                <div><b>{openRoles ? fmt(openRoles) : fmt(boards)}</b><span>{openRoles ? "open roles tracked" : "career pages watched"}</span></div>
                <div><b>24/7</b><span>always scanning</span></div>
                <div><b>100</b><span>roles in your trial</span></div>
              </div>
            </div>
          </div>
        </section>

        <section className="hq-logos">
          <p>Roles posted right now on career pages your agent watches</p>
          <div className="hq-marquee">
            {[...featured, ...featured].map((n, i) => <span key={i}>{n}</span>)}
          </div>
        </section>

        <section className="hq-section" id="how">
          <div className="hq-wrap">
            <span className="hq-kicker">How it works</span>
            <h2 className="hq-h2">From CV to interviews, without the job-board doom-scroll.</h2>
            <p className="hq-sub">Job hunting is a full-time job. 3sixty does the full-time part so you can do the part only you can: be brilliant in the room.</p>
            <div className="hq-steps">
              <div className="hq-step"><h3>Drop in your CV</h3><p>PDF, Word or pasted text. Your agent reads it like a recruiter: titles, skills, seniority, where you want to work.</p></div>
              <div className="hq-step"><h3>It hunts, everywhere</h3><p>{fmt(boards)}+ company career pages and open job feeds, re-checked every few hours. New roles reach you before the crowd.</p></div>
              <div className="hq-step"><h3>Only the right roles</h3><p>Every role is scored against your CV with the reasons shown. No spray-and-pray, just roles worth your evening.</p></div>
              <div className="hq-step"><h3>It applies for you</h3><p>Your recruiter-reviewed CV and a tailored cover letter for each role. Sent straight to hiring teams where they take email, ready in one click everywhere else.</p></div>
            </div>
          </div>
        </section>

        <section className="hq-section alt" id="agent">
          <div className="hq-wrap">
            <span className="hq-kicker">One agent, the whole hunt</span>
            <h2 className="hq-h2">Everything a top-tier headhunter does. For everyone, all the time.</h2>
            <p className="hq-sub">The best recruiters guard their time for six-figure placements. 3sixty gives every candidate the same relentless attention.</p>
            <div className="hq-features">
              <div className="hq-feature"><span className="ico"><Radar /></span><h3>500+ career pages at once</h3><p>Employer boards on Greenhouse, Lever, Ashby, Workable and SmartRecruiters, plus open remote-job feeds. Scanned in parallel, all day.</p></div>
              <div className="hq-feature"><span className="ico"><Target /></span><h3>Matching that explains itself</h3><p>Title fit, the skills a role actually uses, seniority, location and remote fit. Every match shows exactly why it made the cut.</p></div>
              <div className="hq-feature"><span className="ico"><Sparkles /></span><h3>Real recruiters review your CV</h3><p>Not an AI rewrite. A recruiter restructures your CV for the roles you want, ATS-safe and outcome-led, and sends it back within 24 hours.</p></div>
              <div className="hq-feature"><span className="ico"><Send /></span><h3>Autopilot applications</h3><p>Set your bar and daily limit. Your agent writes the cover letter, attaches your CV and applies where employers accept email.</p></div>
              <div className="hq-feature"><span className="ico"><BellRing /></span><h3>Alerts the moment roles drop</h3><p>New roles that fit you land in your feed and notifications, so you’re early in the stack instead of applicant #900.</p></div>
              <div className="hq-feature"><span className="ico"><Megaphone /></span><h3>People who need what you do</h3><p>Freelancer or consultant? Your agent spots public posts from people asking for your service, and points you straight to them.</p></div>
            </div>
          </div>
        </section>

        <section className="hq-section" id="trial">
          <div className="hq-wrap hq-promise">
            <div>
              <span className="hq-kicker">The 10-day promise</span>
              <h2 className="hq-h2">Up to 100 roles that fit you, in your first 10 days. Free.</h2>
              <p className="hq-sub">Your first batch arrives minutes after you upload your CV. Then the agent drops fresh, hand-scored roles into your feed every day of your trial, with the strongest flagged for you to act on first.</p>
              <div style={{ marginTop: 30, display: "flex", gap: 12, flexWrap: "wrap" }}>
                <Link href="/signup" className="hq-btn primary lg">Claim your 100 roles <ArrowRight /></Link>
              </div>
            </div>
            <div className="hq-timeline">
              <div className="hq-tl"><span className="hq-mono">MINUTE 1</span><div><b>CV read, profile built</b><span>Target titles, skills and seniority set</span></div><strong>✓</strong></div>
              <div className="hq-tl"><span className="hq-mono">DAY 1</span><div><b>Recruiter-reviewed CV back</b><span>ATS-optimized by a real person, within 24 hours</span></div><strong>✓</strong></div>
              <div className="hq-tl"><span className="hq-mono">MINUTE 2</span><div><b>First drop lands</b><span>Your best current matches, scored and explained</span></div><strong>15</strong></div>
              <div className="hq-tl"><span className="hq-mono">DAYS 2–9</span><div><b>Daily drops + alerts</b><span>New roles the moment employers post them</span></div><strong>+85</strong></div>
              <div className="hq-tl"><span className="hq-mono">DAY 10</span><div><b>Your pipeline, built</b><span>Applications out, CVs tailored, interviews booked</span></div><strong>100</strong></div>
            </div>
          </div>
        </section>

        <section className="hq-section alt" id="pricing">
          <div className="hq-wrap">
            <span className="hq-kicker">Pricing</span>
            <h2 className="hq-h2">Less than one hour of a recruiter’s time. Per month.</h2>
            <p className="hq-sub">Start free for 10 days. Keep your agent working when you see the roles it finds.</p>
            <div className="hq-pricing">
              <div className="hq-plan">
                <h3>Free trial</h3><p style={{ color: "var(--muted)", margin: 0 }}>Everything, for 10 days</p>
                <div className="price">$0 <small>/ 10 days</small></div>
                <ul>
                  <li><Check /> Up to 100 matched roles</li>
                  <li><Check /> One expert CV review by a recruiter</li>
                  <li><Check /> Tailored cover letters &amp; applications</li>
                  <li><Check /> New-role alerts &amp; service signals</li>
                </ul>
                <Link href="/signup" className="hq-btn">Start free</Link>
              </div>
              <div className="hq-plan featured">
                <h3>Pro</h3><p style={{ color: "var(--muted)", margin: 0 }}>Your agent, always on</p>
                <div className="price">{process.env.NEXT_PUBLIC_PRICE_LABEL || "$29/month"}</div>
                <ul>
                  <li><Check /> Every strong match, every day</li>
                  <li><Check /> Expert CV reviews, back in 24 hours</li>
                  <li><Check /> Autopilot applications, up to 25 a day</li>
                  <li><Check /> Priority scanning &amp; instant alerts</li>
                  <li><Check /> Cancel anytime from billing</li>
                </ul>
                <Link href="/signup" className="hq-btn primary">Start with 10 days free</Link>
              </div>
            </div>
          </div>
        </section>

        <section className="hq-section" id="faq">
          <div className="hq-wrap">
            <span className="hq-kicker">Questions</span>
            <h2 className="hq-h2">Straight answers.</h2>
            <div className="hq-faq">
              <details><summary>Where do the jobs come from?</summary><p>Directly from employers’ own career pages on Greenhouse, Lever, Ashby, Workable and SmartRecruiters, plus open remote-job feeds such as Remotive and Remote OK. That’s {fmt(boards)}+ sources today, and we add more every week. Every role links back to the employer’s original posting.</p></details>
              <details><summary>Does it really apply for me?</summary><p>Yes, within limits you control. When a posting accepts applications by email, your agent sends your tailored cover letter and CV to the hiring team, with replies coming straight to your inbox. When an employer requires their own form, the agent prepares everything and you submit in one click. Autopilot is off until you turn it on.</p></details>
              <details><summary>Who works on my CV?</summary><p>A real recruiter, not an AI. Send your CV with the roles you’re targeting and anything we should know. Within 24 hours you get back an ATS-optimized version built from your real experience, with notes on what we changed. Every file is checked for safety on your device before it’s uploaded.</p></details>
              <details><summary>What if my field is niche?</summary><p>The agent widens its net to good-but-not-perfect fits during your trial, and you can add target titles, locations and skills at any time. Matches are re-scored instantly when you do.</p></details>
              <details><summary>What are service signals?</summary><p>If you also freelance or consult, tell your agent what you offer. It watches public posts on Hacker News and Mastodon for people asking for exactly that, and alerts you with a link to the post so you can reach out first.</p></details>
              <details><summary>Is my CV private?</summary><p>Your CV is used only to find and apply to roles for you. It’s only sent to an employer when you, or your autopilot rules, choose to apply. You can replace or remove it at any time.</p></details>
            </div>
          </div>
        </section>

        <section className="hq-final">
          <div className="hq-wrap" style={{ position: "relative" }}>
            <span className="hq-kicker">Your next role is already posted</span>
            <h2 className="hq-h2">Let your agent find it tonight.</h2>
            <p className="hq-sub" style={{ margin: "0 auto 30px" }}>Ten days free. Up to 100 roles. One CV.</p>
            <Link href="/signup" className="hq-btn primary lg">Start free <Zap /></Link>
          </div>
        </section>
      </main>

      <footer className="hq-footer">
        <div className="hq-wrap">
          <span className="hq-logo" style={{ fontSize: 17 }}><img src="/favicon.svg" alt="" style={{ width: 24, height: 24 }} />3sixty</span>
          <span>© {new Date().getFullYear()} 3sixty. Employer names identify public career pages we index; 3sixty is not affiliated with them.</span>
          <nav>
            <Link href="/login">Sign in</Link>
            <Link href="/signup">Start free</Link>
            <a href="#faq"><ShieldCheck style={{ width: 14, height: 14, verticalAlign: -2 }} /> Privacy</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
