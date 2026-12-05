import Link from "next/link";
import { ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import { CHECKER, pagesOf, pathOf } from "@/lib/hq/content";
import { Wordmark } from "./brand";

/** Public site header. On the homepage the nav scrolls to sections; elsewhere it links back to them. */
export function SiteHeader({ home = false, signedIn = false }: { home?: boolean; signedIn?: boolean }) {
  const h = (id: string) => (home ? `#${id}` : `/#${id}`);
  return (
    <header className="hq-top">
      <div className="hq-wrap">
        <Link href="/" aria-label="3sixty home" style={{ textDecoration: "none" }}><Wordmark /></Link>
        <nav>
          <a href={h("how")}>How it works</a>
          <a href={h("experts")}>CV experts</a>
          <Link href={CHECKER}>Free ATS check</Link>
          <a href={h("pricing")}>Pricing</a>
          <Link href="/resources">Guides</Link>
        </nav>
        <div className="cta">
          {signedIn ? <Link href="/jobs" className="hq-btn go sm">My workspace <ArrowRight /></Link> : <>
            <Link href="/login" className="hq-btn ghost sm">Log in</Link>
            <Link href="/signup" className="hq-btn go sm">Start free <ArrowRight /></Link>
          </>}
        </div>
      </div>
    </header>
  );
}

/** Public site footer: every content page is linked from here, so each is two clicks from anywhere. */
export function SiteFooter({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <footer className="hq-footer">
      <div className="hq-wrap hq-footer-grid hq-footer-grid-wide">
        <div>
          <Wordmark size={20} />
          <p style={{ margin: "12px 0 0", maxWidth: 320, lineHeight: 1.6 }}>AI job search with real CV experts: live roles matched to your CV, and your CV made ready for them.</p>
          <span className="hq-foot-trust" style={{ marginTop: 14 }}><Sparkles /> Nothing invented on your CV</span>
          <span className="hq-foot-trust"><ShieldCheck /> Files checked before upload</span>
        </div>
        <div><b>Product</b>{pagesOf("features").map((p) => <Link key={p.slug} href={pathOf(p)}>{short(p.title)}</Link>)}<Link href={CHECKER}>Free ATS CV checker</Link><Link href="/#pricing">Pricing</Link></div>
        <div><b>Who it’s for</b>{pagesOf("for").map((p) => <Link key={p.slug} href={pathOf(p)}>{short(p.title)}</Link>)}</div>
        <div><b>Guides</b>{pagesOf("guides").map((p) => <Link key={p.slug} href={pathOf(p)}>{short(p.title)}</Link>)}</div>
        <div><b>Compare</b>{pagesOf("compare").map((p) => <Link key={p.slug} href={pathOf(p)}>{short(p.title)}</Link>)}<b style={{ marginTop: 14 }}>Account</b>{signedIn ? <Link href="/jobs">My workspace</Link> : <><Link href="/signup">Start free</Link><Link href="/login">Log in</Link></>}</div>
      </div>
      <div className="hq-wrap hq-footer-base">© {new Date().getFullYear()} 3sixty. All rights reserved.</div>
    </footer>
  );
}

/** Footer link text: the page title up to its first colon or question mark. */
const LINK: Record<string, string> = {
  "AI job matching that explains every match": "AI job matching",
  "Expert CV review by real people, back in 12 to 48 hours": "Expert CV review",
  "Auto-apply with a tailored cover letter for every role": "Auto-apply",
  "ATS CV check against the exact job you want": "ATS CV check",
  "Job search for software engineers, on autopilot": "Software engineers",
  "Job search for product and UX designers": "Product & UX designers",
  "Changing careers: find roles that value what you already do": "Career changers",
  "Graduate and entry-level job search": "Graduates",
  "Find remote jobs that fit your CV": "Remote job seekers",
  "How to get your CV past an ATS (applicant tracking system)": "How to pass ATS",
  "How to tailor your CV to a job description in 15 minutes": "Tailor your CV to a job",
  "How to find the right keywords for your CV": "Find CV keywords",
  "ATS-friendly CV format: what to use and what to avoid": "ATS-friendly CV format",
  "How to write CV bullet points that show results": "CV bullet points",
  "How many jobs should you apply for each week?": "How many jobs to apply for",
  "How to follow up on a job application (with templates)": "Follow-up templates",
  "3sixty vs job boards: which finds you better roles?": "3sixty vs job boards",
  "Mass auto-apply vs tailored applications": "Auto-apply vs tailored",
  "CV writing service vs AI CV builder: which should you use?": "CV writer vs AI builder",
};
export const short = (t: string) => LINK[t] ?? t.split(/[:?(]/)[0].trim();
