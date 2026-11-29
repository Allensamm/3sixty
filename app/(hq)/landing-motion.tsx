"use client";
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Check, FileText, Radar as RadarIcon, Send, ShieldCheck, Sparkles, Target, Upload, UserCheck } from "lucide-react";

/** Scroll reveals for [data-reveal] and count-ups for [data-count] anywhere on the page.
 *  fromTo with explicit end values (not from): a from() reads the element's current position as its
 *  end point, so a card caught mid CSS-transition could finish 28px low. clearProps hands the element
 *  back to CSS afterwards so hover effects keep working. */
export function LandingMotion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
        gsap.fromTo(el, { y: 34, opacity: 0 }, { y: 0, opacity: 1, clearProps: "transform,opacity", duration: 0.9, ease: "power3.out", delay: Number(el.dataset.reveal) || 0, scrollTrigger: { trigger: el, start: "top 88%", once: true } });
      });
      gsap.utils.toArray<HTMLElement>("[data-stagger]").forEach((group) => {
        gsap.fromTo(group.children, { y: 28, opacity: 0 }, { y: 0, opacity: 1, clearProps: "transform,opacity", duration: 0.75, ease: "power3.out", stagger: 0.08, scrollTrigger: { trigger: group, start: "top 85%", once: true } });
      });
      gsap.utils.toArray<HTMLElement>("[data-count]").forEach((el) => {
        const end = Number(el.dataset.count) || 0, o = { v: 0 };
        gsap.to(o, { v: end, duration: 1.8, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 90%", once: true }, onUpdate: () => (el.textContent = Math.round(o.v).toLocaleString("en-US")) });
      });
      // Hero headline: words rise in.
      gsap.fromTo(".hq-hero h1 .w", { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, clearProps: "transform,opacity", duration: 0.9, ease: "expo.out", stagger: 0.06, delay: 0.1 });
    });
    return () => ctx.revert();
  }, []);
  return null;
}

const STEPS = [
  { n: "01", icon: Upload, title: "Drop in your CV", text: "PDF, Word or even a photo. It’s checked for safety on your own device before it’s uploaded, then read like a hiring manager would: your titles, skills, seniority and where you want to work." },
  { n: "02", icon: RadarIcon, title: "3sixty sweeps the market", text: "3sixty scans the hiring market around the clock. New roles reach you hours after they’re posted, not weeks." },
  { n: "03", icon: Target, title: "Only roles worth your evening", text: "Every role is scored against your CV, and you see exactly why it made the cut. Turn on autopilot and the strongest fits get a tailored application automatically." },
  { n: "04", icon: UserCheck, title: "3sixty sharpens your CV", text: "Send your CV for expert review and 3sixty returns an ATS-optimized version within 24 hours, built from your real experience. Then you show up to the interviews." },
];

function Visual({ step }: { step: number }) {
  if (step === 0)
    return (
      <div className="hq-demo">
        <div className="hq-demo-file"><FileText /><div><b>Adaeze_Okafor_CV.pdf</b><span>2 pages · 184 KB</span></div></div>
        {["File type confirmed: PDF", "No scripts, macros or hidden files", "Text read on your device"].map((t, i) => (
          <div key={t} className="hq-demo-line" style={{ animationDelay: 0.25 + i * 0.35 + "s" }}><ShieldCheck />{t}</div>
        ))}
        <div className="hq-demo-chips" style={{ animationDelay: "1.4s" }}>{["Product Designer", "UX Designer", "Figma", "Design systems", "Remote"].map((c) => <span key={c} className="hq-chip mint">{c}</span>)}</div>
      </div>
    );
  if (step === 1)
    return (
      <div className="hq-demo hq-demo-center">
        <div className="hq-radar scanning" style={{ justifySelf: "center", width: 230 }}>
          <svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="96" fill="rgba(115,237,175,.06)" />{[30, 54, 78].map((r) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="rgba(185,196,198,.12)" strokeDasharray="2 4" />)}</svg>
          <div className="beam" />
          <div className="center"><b>24/7</b><span>scanning</span></div>
        </div>
        <div className="hq-demo-ticker">{["Design", "Product", "Fintech", "Remote", "Hybrid", "Senior", "Lagos", "London"].map((n, i) => <span key={n} style={{ animationDelay: i * 0.22 + "s" }}>{n}</span>)}</div>
      </div>
    );
  if (step === 2)
    return (
      <div className="hq-demo">
        {[["Senior Product Designer", "Fintech · Remote", 94], ["Product Designer, Growth", "Lagos · Hybrid", 88], ["UX Designer, Design Systems", "London · Remote", 83]].map(([t, w, s], i) => (
          <div key={t as string} className="hq-demo-role" style={{ animationDelay: i * 0.18 + "s" }}>
            <span className="hq-co" style={{ background: ["#9ef0c6", "#c9bfff", "#9fd8ff"][i] }}>{(t as string)[0]}</span>
            <div><b>{t}</b><span>{w}</span></div>
            <strong>{s}%</strong>
          </div>
        ))}
        <div className="hq-demo-line" style={{ animationDelay: "0.8s" }}><Send />Autopilot sent 3 tailored applications today</div>
      </div>
    );
  return (
    <div className="hq-demo">
      <div className="hq-demo-file"><UserCheck /><div><b>Expert review · back in 19h</b><span>Reviewed by 3sixty</span></div></div>
      {["Summary rebuilt around fintech impact", "8 bullets rewritten as action → result", "ATS-safe layout, keywords from your target roles"].map((t, i) => (
        <div key={t} className="hq-demo-line" style={{ animationDelay: 0.25 + i * 0.35 + "s" }}><Check />{t}</div>
      ))}
      <div className="hq-demo-line" style={{ animationDelay: "1.4s", color: "var(--gold)" }}><Sparkles />Interview booked: Product Designer, Growth</div>
    </div>
  );
}

/** Sticky walkthrough: the picture on the right changes as each step scrolls into view. */
export function HowItWorks() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.i))),
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <div className="hq-walk">
      <div className="hq-walk-steps">
        {STEPS.map((s, i) => (
          <div key={s.n} data-i={i} ref={(el) => void (refs.current[i] = el)} className={"hq-walk-step" + (active === i ? " on" : "")}>
            <span className="hq-mono">{s.n}</span>
            <h3><s.icon />{s.title}</h3>
            <p>{s.text}</p>
          </div>
        ))}
      </div>
      <div className="hq-walk-visual">
        <div className="hq-console" key={active}>
          <div className="hq-console-head"><span className="hq-dot" /> {STEPS[active].title}<span className="hq-mono">EXAMPLE · STEP {STEPS[active].n}</span></div>
          <Visual step={active} />
        </div>
        <div className="hq-walk-dots">{STEPS.map((s, i) => <i key={s.n} className={active === i ? "on" : ""} />)}</div>
      </div>
    </div>
  );
}
