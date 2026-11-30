"use client";
// Everything that makes Launch, Orbit and Full 360 look and feel different in the workspace:
// the plan's colour and badge, the live plan card in the sidebar, the plan comparison,
// locked-feature buttons, and the plan-aware first-time tour.
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Compass, Crown, Lock, Orbit, Rocket, X } from "lucide-react";
import { TIERS } from "@/lib/hq/plans";

export type PlanId = "trial" | "hunter" | "headhunter" | "executive" | "expired";
export type PlanLimits = {
  matchesPerDay: number; autopilotPerDay: number; reviewsPerMonth: number; reviewHours: number; services: number;
  tailorsPerMonth: number; linkedinPerMonth: number; linkedinRewrite: boolean; callsPerMonth: number; interviewPrep: boolean; priority: number;
};
/** The slice of the workspace's /me payload this module needs. */
export type PlanMe = {
  user: { id: string; name: string };
  trial: { plan: string; paid: boolean; tierName: string; active: boolean; daysLeft: number; target: number; days: number; limits?: PlanLimits };
  profile: unknown;
  counts: { delivered: number; today: number; auto_today?: number };
};
type Go = (v: string, extra?: Record<string, string>) => void;

export const LOOK: Record<PlanId, { name: string; icon: typeof Rocket; cls: string; perks: string }> = {
  trial: { name: "Launch · free trial", icon: Rocket, cls: "launch", perks: "Plan perks" },
  hunter: { name: "Launch", icon: Rocket, cls: "launch", perks: "Plan perks" },
  headhunter: { name: "Orbit", icon: Orbit, cls: "orbit", perks: "Orbit perks" },
  executive: { name: "Full 360", icon: Crown, cls: "full", perks: "Full 360 concierge" },
  expired: { name: "No active plan", icon: Lock, cls: "none", perks: "Plans" },
};
export const planOf = (p: string): PlanId => (p in LOOK ? (p as PlanId) : "expired");
const TIER_LOOK: Record<string, PlanId> = { hunter: "hunter", headhunter: "headhunter", executive: "executive" };
/** First name, capitalised: people often sign up in lower case. */
const firstName = (n: string) => { const f = n.trim().split(" ")[0] || n; return f.charAt(0).toUpperCase() + f.slice(1); };
const fmt = (n: number) => n.toLocaleString("en-US");

/** Small coloured badge naming a plan. */
export function PlanTag({ plan, short = false }: { plan: PlanId; short?: boolean }) {
  const L = LOOK[plan];
  return <span className={"hq-plan-tag " + L.cls}><L.icon />{short && plan === "trial" ? "Launch" : L.name}</span>;
}

/** Sidebar card: the plan, time left, and today's usage against what the plan allows. */
export function PlanCard({ me, go }: { me: PlanMe; go: Go }) {
  const plan = planOf(me.trial.plan), t = me.trial, L = t.limits;
  const meters: { label: string; used: number; max: number }[] = [];
  if (t.active && L) {
    if (plan === "trial") meters.push({ label: "Trial roles", used: me.counts.delivered, max: t.target });
    else meters.push({ label: "Matches today", used: me.counts.today, max: L.matchesPerDay });
    meters.push({ label: "Autopilot today", used: me.counts.auto_today ?? 0, max: L.autopilotPerDay });
  }
  const next = plan === "trial" || plan === "hunter" ? "Upgrade to Orbit" : plan === "headhunter" ? "Go Full 360" : null;
  return (
    <div className={"hq-plancard " + LOOK[plan].cls} data-tour="plan">
      <div className="hq-plancard-top">
        <PlanTag plan={plan} short />
        <small>{!t.active ? (plan === "expired" ? "Paused" : "") : t.paid ? `${t.daysLeft}d left` : `${t.daysLeft} of ${t.days} days left`}</small>
      </div>
      {meters.map((m) => (
        <div key={m.label} className="hq-meter">
          <span>{m.label}<b>{m.max >= 1000 ? `${fmt(m.used)} · unlimited` : `${fmt(Math.min(m.used, m.max))} / ${fmt(m.max)}`}</b></span>
          <i><u style={{ width: (m.max >= 1000 ? 100 : Math.min(100, (m.used / Math.max(1, m.max)) * 100)) + "%" }} /></i>
        </div>
      ))}
      {!t.active ? <button className="hq-btn primary sm" onClick={() => go("billing")}>See plans</button>
        : plan === "executive" ? <button className="hq-btn sm" onClick={() => go("perks")}><Crown /> Open concierge</button>
          : <div className="hq-plancard-actions">
            <button className="hq-btn primary sm" onClick={() => go("billing", next === "Go Full 360" ? { plan: "executive" } : {})}>{t.paid && t.daysLeft <= 5 ? "Renew" : next}</button>
          </div>}
    </div>
  );
}

// ── What each plan includes, row by row ────────────────────────────────────
type Row = { label: string; value: (l: PlanLimits) => string | boolean };
const ROWS: Row[] = [
  { label: "Matched roles a day", value: (l) => (l.matchesPerDay >= 1000 ? "Unlimited" : String(l.matchesPerDay)) },
  { label: "Sweep priority", value: (l) => ["", "Standard", "Priority", "First in line"][l.priority] || "Standard" },
  { label: "Autopilot applications a day", value: (l) => String(l.autopilotPerDay) },
  { label: "Expert CV reviews a month", value: (l) => (l.reviewsPerMonth >= 1000 ? "Unlimited" : String(l.reviewsPerMonth)) },
  { label: "Review turnaround", value: (l) => `${l.reviewHours} hours` },
  { label: "CVs tailored by 3sixty for a job", value: (l) => (l.tailorsPerMonth ? `${l.tailorsPerMonth} a month` : false) },
  { label: "LinkedIn profile review", value: (l) => (l.linkedinPerMonth ? (l.linkedinRewrite ? "Review + rewrite" : "Review") : false) },
  { label: "1:1 career call", value: (l) => (l.callsPerMonth ? "Monthly, 30 min" : false) },
  { label: "Interview prep notes", value: (l) => (l.interviewPrep ? "Every interview" : false) },
  { label: "Freelance services watched", value: (l) => String(l.services) },
];

/** Side-by-side plans with the current one highlighted, so the difference is obvious. */
export function PlanMatrix({ current, go }: { current: PlanId; go: Go }) {
  const cur = current === "trial" ? "hunter" : current;
  return (
    <section className="hq-panel hq-matrix">
      <div className="hq-panel-head"><Compass style={{ width: 17, color: "var(--plan)" }} /><h2>What each plan includes</h2></div>
      <div className="hq-matrix-scroll">
        <table>
          <thead>
            <tr><th />{TIERS.map((t) => (
              <th key={t.id} className={(TIER_LOOK[t.id] === cur ? "cur " : "") + LOOK[TIER_LOOK[t.id]].cls}>
                <PlanTag plan={TIER_LOOK[t.id]} /><span className="hq-matrix-price">${t.price}/mo</span>{TIER_LOOK[t.id] === cur && <em>{current === "trial" ? "Your trial" : "Your plan"}</em>}
              </th>))}</tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.label}><td>{r.label}</td>{TIERS.map((t) => {
                const v = r.value(t);
                return <td key={t.id} className={TIER_LOOK[t.id] === cur ? "cur" : ""}>{v === false ? <Lock className="no" /> : <><Check className="yes" />{v}</>}</td>;
              })}</tr>
            ))}
            <tr className="hq-matrix-cta"><td />{TIERS.map((t) => {
              const id = TIER_LOOK[t.id], rank = ["hunter", "headhunter", "executive"];
              const isCur = id === cur && current !== "trial";
              const lower = rank.indexOf(id) < rank.indexOf(cur);
              return <td key={t.id} className={id === cur ? "cur" : ""}>
                {isCur ? <span className="hq-chip">Current plan</span> : lower ? null
                  : <button className={"hq-btn sm" + (id === "executive" ? " go" : " primary")} onClick={() => go("billing", { plan: t.id })}>{current === "trial" && id === "hunter" ? "Keep Launch" : `Get ${t.name}`}</button>}
              </td>;
            })}</tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** A plan-only feature on a lower plan: still visible, clearly locked, one click to the plan that has it. */
export function LockedFeature({ label, plan, go }: { label: string; plan: "headhunter" | "executive"; go: Go }) {
  return (
    <button className="hq-btn hq-locked-btn" onClick={() => go("billing", { plan })} title={`Included in ${LOOK[plan].name}`}>
      <Lock /> {label} <PlanTag plan={plan} />
    </button>
  );
}

/** Plan-specific headline under the Today hero: what this plan is doing for you, and what the next one adds. */
export function PlanStrip({ me, go }: { me: PlanMe; go: Go }) {
  const plan = planOf(me.trial.plan), L = me.trial.limits;
  if (!L || !me.trial.active) return null;
  const items: Record<PlanId, string[]> = {
    trial: [`Up to ${me.trial.target} matched roles in ${me.trial.days} days`, `${L.autopilotPerDay} autopilot applications a day`, "1 expert CV review included"],
    hunter: [`Up to ${L.matchesPerDay} matches a day`, `${L.autopilotPerDay} autopilot applications a day`, `${L.reviewsPerMonth} expert CV review a month (${L.reviewHours}h)`],
    headhunter: ["Priority sweeps", `Up to ${L.matchesPerDay} matches a day`, `${L.reviewsPerMonth} reviews a month (${L.reviewHours}h)`, `${L.tailorsPerMonth} CVs tailored by 3sixty`, "LinkedIn review"],
    executive: ["First in line on every sweep", "Unlimited matches & reviews (12h)", `${L.tailorsPerMonth} tailored CVs`, "LinkedIn rewrite", "Monthly 1:1 call", "Interview prep"],
    expired: [],
  };
  const upsell = plan === "trial" || plan === "hunter"
    ? { to: "headhunter", text: "Orbit adds priority sweeps, 3× the matches, CVs tailored by 3sixty and a LinkedIn review." }
    : plan === "headhunter" ? { to: "executive", text: "Full 360 puts you first in line, with unlimited reviews, a monthly 1:1 call and interview prep." } : null;
  return (
    <div className={"hq-planstrip " + LOOK[plan].cls}>
      <div className="hq-planstrip-main">
        <PlanTag plan={plan} />
        <ul>{items[plan].map((x) => <li key={x}><Check />{x}</li>)}</ul>
      </div>
      {upsell ? <button className="hq-planstrip-up" onClick={() => go("perks")}><span>{upsell.text}</span><b>Compare plans <ArrowRight /></b></button>
        : <button className="hq-planstrip-up" onClick={() => go("perks")}><span>Your concierge: book your call, request reviews and LinkedIn rewrite.</span><b>Open concierge <ArrowRight /></b></button>}
    </div>
  );
}

// ── First-time tour ────────────────────────────────────────────────────────
type Step = { sel?: string; title: string; body: string; side?: boolean };

function stepsFor(me: PlanMe): Step[] {
  const plan = planOf(me.trial.plan), L = me.trial.limits, name = firstName(me.user.name);
  const hello: Record<PlanId, string> = {
    trial: `You’re on the Launch free trial: ${me.trial.days} days, up to ${me.trial.target} matched roles and one expert CV review, no card needed. Here’s a one-minute tour.`,
    hunter: `You’re on Launch: up to ${L?.matchesPerDay} matched roles and ${L?.autopilotPerDay} autopilot applications a day, plus a monthly expert CV review. Here’s a one-minute tour.`,
    headhunter: `You’re on Orbit: priority sweeps, up to ${L?.matchesPerDay} matches a day, two expert reviews, CVs tailored by 3sixty and a LinkedIn review every month. Here’s a one-minute tour.`,
    executive: `You’re on Full 360, our white-glove plan: first in line on every sweep, unlimited matches and expert reviews, a monthly 1:1 career call and interview prep. Here’s a one-minute tour.`,
    expired: "Here’s a one-minute tour of your workspace.",
  };
  const reviews = !L ? "" : L.reviewsPerMonth >= 1000 ? `Unlimited expert reviews on your plan, back within ${L.reviewHours} hours.` : plan === "trial" ? "Your trial includes one expert review, back within a day." : `${L.reviewsPerMonth} expert review${L.reviewsPerMonth > 1 ? "s" : ""} a month on your plan, back within ${L.reviewHours} hours.`;
  const perks: Record<PlanId, string> = {
    trial: "See what each plan adds. Orbit and Full 360 add CVs tailored by 3sixty, LinkedIn reviews, a career call and interview prep.",
    hunter: "See exactly what Orbit and Full 360 add, and upgrade in one click when you’re ready.",
    headhunter: "Request your LinkedIn review and track your tailored CVs here. Your allowance resets every 30 days.",
    executive: "Your concierge: book your monthly 1:1 call, request your LinkedIn rewrite and track every expert request.",
    expired: "Compare plans and switch 3sixty back on.",
  };
  return [
    { title: `Welcome to 3sixty, ${name}`, body: hello[plan] },
    { sel: "[data-tour=plan]", side: true, title: "Your plan, live", body: plan === "trial" ? "Days left and roles delivered so far. Upgrade any time: everything you’ve built carries over." : "Today’s usage against what your plan includes. It resets every day." },
    { sel: "[data-tour=nav-profile]", side: true, title: me.profile ? "Your CV & profile" : "Start here: your CV", body: me.profile ? "Update your CV, target titles, skills and locations. Every role is re-scored the moment you change them." : "Upload your CV first. 3sixty reads it in about a minute and your first matched roles arrive straight after." },
    { sel: "[data-tour=nav-matches]", side: true, title: "Matches, every day", body: `${plan === "trial" ? `Up to ${me.trial.target} roles over your trial` : L && L.matchesPerDay >= 1000 ? "Unlimited matches" : `Up to ${L?.matchesPerDay} matches a day`}, each still hiring and scored against your CV. Open any role and press “Check my CV for this job” to see how screening software reads you.` },
    { sel: "[data-tour=nav-applications]", side: true, title: "Track every application", body: L?.interviewPrep ? "Mark a role as Interview and 3sixty sends prep notes for it automatically." : "Everything you and autopilot apply for, in one place. Move each through to interview and offer." },
    { sel: "[data-tour=nav-resumes]", side: true, title: "CV studio & expert reviews", body: `Tailored CVs and cover letters for any role. ${reviews}` },
    { sel: "[data-tour=nav-agent]", side: true, title: "Autopilot", body: `Turn it on and 3sixty applies to your strongest matches with a tailored cover letter, up to ${L?.autopilotPerDay ?? 5} a day on your plan. It’s off until you switch it on.` },
    { sel: "[data-tour=nav-perks]", side: true, title: LOOK[plan].perks, body: perks[plan] },
    { sel: "[data-tour=gigs]", side: true, title: "Gig Desk, free for everyone", body: "Freelance gigs posted in the last 12 hours, matched to what you do. Free on every plan." },
    { sel: "[data-tour=sweep]", title: "Run 3sixty now", body: "3sixty scans the market around the clock. Press this any time for a fresh sweep." },
    { title: "You’re all set", body: me.profile ? "Head to your matches and start applying. 3sixty keeps working while you’re away." : "Upload your CV and 3sixty starts hunting right away." },
  ];
}

const tourKey = (id: string) => `3s.tour.v1.${id}`;
export const tourSeen = (id: string) => { try { return localStorage.getItem(tourKey(id)) === "done"; } catch { return true; } };

/** Spotlight tour. Steps whose target isn't on screen are skipped. On phones the menu is opened for sidebar steps. */
export function Tour({ me, onClose, setMenu, finish }: { me: PlanMe; onClose: () => void; setMenu: (o: boolean) => void; finish: () => void }) {
  const [steps] = useState(() => stepsFor(me));
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vw, setVw] = useState(0);
  const s = steps[i];

  const close = useCallback((done: boolean) => {
    try { localStorage.setItem(tourKey(me.user.id), "done"); } catch { /* private mode */ }
    setMenu(false);
    onClose();
    if (done) finish();
  }, [me.user.id, onClose, setMenu, finish]);

  const find = useCallback((step: Step) => {
    if (!step.sel) return null;
    const el = document.querySelector<HTMLElement>(step.sel);
    return el && el.getClientRects().length ? el : null;
  }, []);

  // Move to the next step that exists on this screen.
  const move = useCallback((dir: 1 | -1) => {
    let n = i + dir;
    const mobile = window.innerWidth <= 820;
    while (n > 0 && n < steps.length - 1 && steps[n].sel && !document.querySelector(steps[n].sel!)) n += dir;
    if (n < 0) return;
    if (n >= steps.length) return close(true);
    setMenu(mobile && !!steps[n].side);
    setI(n);
  }, [i, steps, close, setMenu]);

  useLayoutEffect(() => {
    let raf = 0;
    const measure = () => {
      setVw(window.innerWidth);
      const el = find(s);
      setRect(el ? el.getBoundingClientRect() : null);
    };
    const el = find(s);
    el?.scrollIntoView({ block: "nearest" });
    // The mobile menu slides in: measure again once it has settled.
    measure();
    const t = window.setTimeout(measure, 300);
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    window.addEventListener("resize", on);
    window.addEventListener("scroll", on, true);
    return () => { window.clearTimeout(t); cancelAnimationFrame(raf); window.removeEventListener("resize", on); window.removeEventListener("scroll", on, true); };
  }, [s, find]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(false);
      if (e.key === "ArrowRight" || e.key === "Enter") move(1);
      if (e.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close, move]);

  const pad = 6, W = 340;
  const mobile = vw > 0 && vw <= 600;
  let style: React.CSSProperties = {};
  if (rect && !mobile) {
    const right = rect.right + 16 + W < vw;
    if (right) style = { left: rect.right + 16, top: Math.max(16, Math.min(rect.top - 8, window.innerHeight - 260)) };
    else style = { left: Math.max(16, Math.min(rect.left, vw - W - 16)), top: rect.bottom + 14 > window.innerHeight - 240 ? Math.max(16, rect.top - 250) : rect.bottom + 14 };
  }
  const visible = steps.filter((x, n) => n === 0 || n === steps.length - 1 || !x.sel || typeof document === "undefined" || document.querySelector(x.sel));
  const pos = visible.indexOf(s);
  const plan = planOf(me.trial.plan);

  return (
    <div className={"hq-tour " + LOOK[plan].cls} role="dialog" aria-modal="true" aria-label="Product tour">
      <div className="hq-tour-veil" onClick={() => close(false)} style={rect ? { background: "transparent", backdropFilter: "none" } : undefined} />
      {rect && <div className="hq-tour-spot" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />}
      <div className={"hq-tour-card" + (rect && !mobile ? " anchored" : " center") + (mobile ? " sheet" + (rect && rect.top + rect.height / 2 > window.innerHeight / 2 ? " top" : "") : "")} style={style} key={i}>
        <div className="hq-tour-top">
          {i === 0 ? <PlanTag plan={plan} /> : <span className="hq-mono">{pos + 1} / {visible.length}</span>}
          <button className="hq-icon-btn" aria-label="Skip tour" onClick={() => close(false)}><X /></button>
        </div>
        <b>{s.title}</b>
        <p>{s.body}</p>
        <div className="hq-tour-dots">{visible.map((x) => <i key={x.title} className={x === s ? "on" : ""} />)}</div>
        <div className="hq-tour-actions">
          {i === 0 ? <button className="hq-btn ghost sm" onClick={() => close(false)}>Skip</button> : <button className="hq-btn ghost sm" onClick={() => move(-1)}><ArrowLeft /> Back</button>}
          <button className="hq-btn primary sm" onClick={() => move(1)}>{i === 0 ? "Show me around" : i === steps.length - 1 ? (me.profile ? "See my matches" : "Upload my CV") : "Next"} <ArrowRight /></button>
        </div>
      </div>
    </div>
  );
}
