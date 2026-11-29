"use client";
// 3sixty brand + motion primitives: the orbit mark, the live radar, counters and entrances.
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The 3sixty mark: a 300° orbit with a satellite. Spins while the agent works. */
export function OrbitMark({ size = 28, spinning = false }: { size?: number; spinning?: boolean }) {
  return (
    <svg className={"hq-orbit" + (spinning ? " spinning" : "")} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="hq-orbit-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#73edaf" />
          <stop offset="1" stopColor="#a99bff" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="15" fill="none" stroke="url(#hq-orbit-g)" strokeWidth="3.2" strokeLinecap="round" strokeDasharray="78.5 15.7" transform="rotate(-60 20 20)" />
      <g className="sat"><circle cx="20" cy="5" r="3.4" fill="#73edaf" /></g>
      <circle cx="20" cy="20" r="4.2" fill="#eef3f2" />
    </svg>
  );
}

export function Wordmark({ size = 21 }: { size?: number }) {
  return (
    <span className="hq-wordmark" style={{ fontSize: size }}>
      <OrbitMark size={Math.round(size * 1.35)} />
      <span>3<b>sixty</b></span>
    </span>
  );
}

/** A number that tweens to its new value. */
export function CountUp({ value, duration = 1.1 }: { value: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = { v: last.current };
    last.current = value;
    if (reduced()) {
      el.textContent = value.toLocaleString("en-US");
      return;
    }
    const t = gsap.to(from, { v: value, duration, ease: "power3.out", onUpdate: () => (el.textContent = Math.round(from.v).toLocaleString("en-US")) });
    return () => void t.kill();
  }, [value, duration]);
  return <span ref={ref}>0</span>;
}

/** Fade-and-rise every [data-anim] child when the container mounts or `dep` changes. */
export function useEntrance<T extends HTMLElement>(dep: unknown = null) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!ref.current || reduced()) return;
    const items = ref.current.querySelectorAll("[data-anim]");
    if (!items.length) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(items, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, ease: "power3.out", stagger: 0.045, clearProps: "transform" });
    }, ref);
    return () => ctx.revert();
  }, [dep]);
  return ref;
}

// Fixed blip positions (angle°, radius 0–1) so server and client render the same markup.
const BLIPS: [number, number][] = [[24, 0.62], [71, 0.38], [118, 0.81], [166, 0.55], [212, 0.72], [259, 0.33], [301, 0.86], [342, 0.47], [140, 0.25], [8, 0.9]];

/**
 * The 3sixty radar: progress toward the trial target, a sweeping beam while the
 * agent is working, and blips that light up as the beam passes.
 */
export function Radar({ value, target, scanning, caption, ticker }: { value: number; target: number | null; scanning: boolean; caption: string; ticker?: string[] }) {
  const arc = useRef<SVGCircleElement>(null);
  const R = 82,
    C = 2 * Math.PI * R;
  const pct = target ? Math.min(1, value / target) : 1;
  useEffect(() => {
    if (!arc.current) return;
    if (reduced()) {
      arc.current.style.strokeDashoffset = String(C * (1 - pct));
      return;
    }
    const t = gsap.to(arc.current, { strokeDashoffset: C * (1 - pct), duration: 1.6, ease: "expo.out" });
    return () => void t.kill();
  }, [pct, C]);
  const [name, setName] = useState(0);
  useEffect(() => {
    if (!scanning || !ticker?.length) return;
    const t = window.setInterval(() => setName((n) => (n + 1) % ticker.length), 650);
    return () => window.clearInterval(t);
  }, [scanning, ticker]);
  return (
    <div className={"hq-radar" + (scanning ? " scanning" : "")}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <radialGradient id="hq-radar-bg"><stop offset="0" stopColor="rgba(115,237,175,.10)" /><stop offset="1" stopColor="rgba(115,237,175,0)" /></radialGradient>
          <linearGradient id="hq-radar-arc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#73edaf" /><stop offset="1" stopColor="#a99bff" /></linearGradient>
        </defs>
        <circle cx="100" cy="100" r="96" fill="url(#hq-radar-bg)" />
        {[30, 54, 78].map((r) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="rgba(185,196,198,.10)" strokeDasharray="2 4" />)}
        <path d="M100 8V192M8 100H192" stroke="rgba(185,196,198,.08)" />
        {BLIPS.map(([a, r], i) => {
          const rad = ((a - 90) * Math.PI) / 180;
          return <circle key={i} className="blip" style={{ ["--a" as string]: a / 360 }} cx={100 + Math.cos(rad) * r * 74} cy={100 + Math.sin(rad) * r * 74} r={i % 3 ? 2.2 : 3} />;
        })}
        <circle cx="100" cy="100" r={R} fill="none" stroke="var(--line-2)" strokeWidth="7" />
        <circle ref={arc} cx="100" cy="100" r={R} fill="none" stroke="url(#hq-radar-arc)" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C} transform="rotate(-90 100 100)" />
      </svg>
      <div className="beam" />
      <div className="center">
        <b>{target ? <CountUp value={value} /> : "∞"}</b>
        <span>{caption}</span>
      </div>
      {scanning && ticker?.length ? <div className="ticker" key={name}>Sweeping <b>{ticker[name]}</b></div> : null}
    </div>
  );
}
