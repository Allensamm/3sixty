"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity as ActivityIcon, ArrowRight, Compass, BadgeCheck, Bell, Bookmark, Bot, BriefcaseBusiness, Check, CheckCircle2,
  ClipboardCheck, Clock, Landmark, Download, ExternalLink, ShieldCheck, UserCheck, FileText, Globe2, Home, LoaderCircle, LogOut, MapPin, Megaphone, Menu,
  Plus, Printer, RefreshCw, ScanSearch, Search, Send, Sparkles, Target, Trash2, Upload, X, Zap,
} from "lucide-react";
import type { Activity, Application, Match, Profile, ResumeDoc, Signal } from "@/lib/hq/types";
import { ACCEPT } from "@/lib/hq/file-guard";
import { TIERS } from "@/lib/hq/plans";
import { checkLocally } from "./cv-local";
import { BankTransfer, type PaymentRow } from "./bank-transfer";
import { CvCheck } from "./cv-check";
import { PlanBenefits } from "./benefits";
import { LOOK, LockedFeature, PlanCard, PlanMatrix, PlanStrip, PlanTag, planOf, Tour, tourSeen, type PlanLimits } from "./plan-ui";
import { CountUp, OrbitMark, Radar as RadarDial, useEntrance, Wordmark } from "../brand";

// Names cycled on the radar while a sweep runs (every one of them is on the sweep list).
const SWEEP_NAMES = ["new postings", "your target titles", "your skills", "your locations", "seniority fit", "fresh openings"];

type View = "today" | "matches" | "applications" | "resumes" | "signals" | "profile" | "agent" | "perks" | "billing" | "queue" | "payments";
type Me = {
  user: { id: string; name: string; email: string; plan: string; autopilot: boolean; autopilot_min: number; daily_cap: number; email_apply: boolean; digest: boolean; agent_run: number; admin: boolean; reviewer: boolean };
  trial: { plan: string; paid: boolean; tierName: string; paidUntil: number; active: boolean; daysLeft: number; elapsed: number; target: number; days: number; ends: number; limits?: PlanLimits };
  profile: (Profile & { cv_name: string; updated: number; ai: boolean }) | null;
  counts: { delivered: number; waiting: number; today: number; strong: number; applications: number; interviews: number; auto_today?: number; unread: number; signals: number; resumes: number; reviews_open: number; queue: number; payments_pending: number };
  world: { live_boards: number; boards: number; open_roles: number; new_today: number; last_check: number | null };
  features: { ai: boolean; mail: boolean; billing: boolean };
  verify?: { verified: boolean; needed: boolean };
  cover: { name: string } | null;
  ready: boolean;
  daily: number;
};
type Resume = { id: string; title: string; role_id: string | null; ai: boolean; created: number; doc?: ResumeDoc; cover_letter?: string };
type Service = { id: string; label: string; keywords: string[]; checked: number };

const VIEWS: { id: View; label: string; icon: typeof Home }[] = [
  { id: "today", label: "Today", icon: Home },
  { id: "matches", label: "Matches", icon: Target },
  { id: "applications", label: "Applications", icon: Send },
  { id: "resumes", label: "CV studio", icon: Sparkles },
  { id: "signals", label: "Service signals", icon: Megaphone },
  { id: "profile", label: "My CV & profile", icon: FileText },
  { id: "agent", label: "3sixty settings", icon: Bot },
  { id: "perks", label: "Plan perks", icon: Compass },
  { id: "billing", label: "Plan & billing", icon: Landmark },
];
const TITLES: Record<View, string> = {
  today: "Today", matches: "Your matches", applications: "Applications", resumes: "CV studio",
  signals: "Service signals", profile: "My CV & profile", agent: "3sixty settings", perks: "Plan perks", billing: "Plan & billing",
  queue: "Review queue",
  payments: "Payments",
};

async function api<T = unknown>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch("/api/hq/" + path, {
    ...init,
    method: init?.method ?? (init?.json !== undefined || init?.body ? "POST" : "GET"),
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: "no-store",
  });
  const out = (await r.json().catch(() => ({}))) as { error?: string };
  if (r.status === 401) location.href = "/login?next=/jobs";
  if (!r.ok) throw new Error(out.error || "Request failed");
  return out as T;
}
const fmt = (n: number | undefined) => (n ?? 0).toLocaleString("en-US");
function ago(t: number) {
  if (!t) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? "now" : m < 60 ? m + "m" : m < 1440 ? Math.floor(m / 60) + "h" : Math.floor(m / 1440) + "d";
}
function hue(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 72%)`;
}
const firstName = (n: string) => { const f = n.trim().split(" ")[0] || n; return f.charAt(0).toUpperCase() + f.slice(1); };

export type Initial = { view?: string; role?: string; id?: string; upgraded?: boolean; payment?: string; plan?: string };
export default function Workspace({ initial }: { initial: Initial }) {
  const [view, setView] = useState<View>(VIEWS.some((x) => x.id === initial.view) || initial.view === "queue" || initial.view === "payments" ? (initial.view as View) : "today");
  const [me, setMe] = useState<Me | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [toast, setToast] = useState(initial.upgraded ? "Payment received. Your plan is active." : initial.payment === "cancelled" ? "Checkout cancelled. You weren’t charged." : initial.payment === "failed" ? "That payment didn’t go through. Check your payment history before trying again." : initial.payment === "pending" ? "Your payment is awaiting confirmation." : "");
  const [menu, setMenu] = useState(false);
  const [openRole, setOpenRole] = useState<string | null>(initial.role ?? null);
  const [resumeId, setResumeId] = useState<string | null>(initial.id ?? null);
  const [running, setRunning] = useState(false);
  const lastUnread = useRef<number | null>(null);
  const [tour, setTour] = useState(false);
  const tourChecked = useRef(false);

  const say = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((t) => (t === m ? "" : t)), 4200);
  }, []);
  const refresh = useCallback(async () => {
    const [m, a] = await Promise.all([api<Me>("me"), api<{ activity: Activity[] }>("activity")]);
    setMe(m);
    setActivity(a.activity);
    // First visit on this device: show the plan-aware tour once.
    if (!tourChecked.current) { tourChecked.current = true; if (!tourSeen(m.user.id)) setTour(true); }
    const fresh = a.activity.filter((x) => !x.read);
    if (lastUnread.current !== null && fresh.length > lastUnread.current && "Notification" in window && Notification.permission === "granted" && document.hidden)
      new Notification("3sixty · " + fresh[0].title, { body: fresh[0].body, icon: "/favicon.svg" });
    lastUnread.current = fresh.length;
    return m;
  }, []);

  useEffect(() => {
    const clear = window.setTimeout(() => setToast((t) => (t.startsWith("You’re on Pro") ? "" : t)), 4200);
    refresh().catch(() => say("Couldn't reach 3sixty. Retrying…"));
    const t = window.setInterval(() => !document.hidden && refresh().catch(() => {}), 30_000);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(clear);
    };
  }, [refresh, say]);

  const go = (v: View, extra?: Record<string, string>) => {
    setView(v);
    setMenu(false);
    const q = new URLSearchParams({ view: v, ...extra });
    history.replaceState(null, "", "/jobs?" + q.toString());
    window.scrollTo({ top: 0 });
  };
  const follow = (link: string) => {
    if (!link) return;
    const q = new URL(link, location.origin).searchParams;
    const v = (q.get("view") as View) || "today";
    if (q.get("role")) setOpenRole(q.get("role"));
    if (q.get("id")) setResumeId(q.get("id"));
    go(v);
  };
  async function runAgent() {
    setRunning(true);
    try {
      const r = await api<{ delivered: number; matched: number; applied: number; prepared: number }>("agent/run", { json: {} });
      say(r.delivered ? `${r.delivered} new role${r.delivered > 1 ? "s" : ""} delivered to your feed` : r.prepared || r.applied ? `${r.applied + r.prepared} applications handled` : "All caught up. 3sixty will keep watching.");
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : "Sweep failed");
    } finally {
      setRunning(false);
    }
  }
  // A profile with nothing delivered yet gets its first sweep straight away.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!me?.profile || !me.trial.active || me.counts.delivered > 0 || autoRan.current) return;
    autoRan.current = true;
    runAgent();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when the first profile loads
  }, [me?.profile, me?.trial.active, me?.counts.delivered]);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.(".hq-glow") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - r.left + "px");
      el.style.setProperty("--my", e.clientY - r.top + "px");
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  async function markRead() {
    await api("activity/read", { json: {} }).catch(() => {});
    setActivity((a) => a.map((x) => ({ ...x, read: true })));
    if (me) setMe({ ...me, counts: { ...me.counts, unread: 0 } });
    lastUnread.current = 0;
  }

  if (!me)
    return (
      <div className="hq-preload" role="status" aria-label="Loading">
        <OrbitMark size={64} />
      </div>
    );
  const t = me.trial;
  const locked = !t.active && !t.paid && !me.user.admin && !me.user.reviewer;
  const plan = planOf(t.plan);
  const PlanIcon = LOOK[plan].icon;
  return (
    <div className={"hq-app plan-" + LOOK[plan].cls}>
      <aside className={"hq-side" + (menu ? " open" : "")}>
        <Link href="/" className="hq-wordmark" aria-label="3sixty home"><Wordmark size={20} /></Link>
        <div className="hq-agent-pill">
          <b><span className="hq-dot" style={!t.active ? { background: "var(--muted)", animation: "none" } : undefined} />{t.active ? "3sixty sweeping 24/7" : "3sixty paused"}</b>
          <span>{fmt(me.world.open_roles)} open roles tracked</span>
        </div>
        <nav className="hq-nav">
          {VIEWS.map((v) => {
            const count = v.id === "matches" ? me.counts.today : v.id === "signals" ? me.counts.signals : 0;
            return (
              <button key={v.id} data-tour={"nav-" + v.id} className={(view === v.id ? "on" : "") + (v.id === "perks" ? " hq-nav-perks" : "")} onClick={() => go(v.id)}>
                {v.id === "perks" ? <PlanIcon /> : <v.icon />}{v.id === "perks" ? LOOK[plan].perks : v.label}
                {count > 0 && <span className="count">{count}</span>}
              </button>
            );
          })}
          {me.user.reviewer && <a className="hq-admin-link" href="/admin"><ShieldCheck />Admin dashboard</a>}
          {me.user.reviewer && (
            <button className={view === "queue" ? "on" : ""} onClick={() => go("queue")}>
              <ClipboardCheck />Review queue{me.counts.queue > 0 && <span className="count">{me.counts.queue}</span>}
            </button>
          )}
          {me.user.admin && (
            <button className={view === "payments" ? "on" : ""} onClick={() => go("payments")}>
              <Landmark />Payments{me.counts.payments_pending > 0 && <span className="count">{me.counts.payments_pending}</span>}
            </button>
          )}
          <a className="hq-gigs-link" data-tour="gigs" href="/gigs"><Megaphone /><span>Gig Desk<small>Free freelance gigs · last 12h</small></span><ArrowRight /></a>
        </nav>
        <div className="hq-side-foot">
          <PlanCard me={me} go={(v, x) => go(v as View, x)} />
          <div className="hq-me">
            <span className="hq-avatar">{me.user.name.slice(0, 1).toUpperCase()}</span>
            <div style={{ minWidth: 0, flex: 1 }}><div style={{ color: "var(--text)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{me.user.name}</div><div style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis" }}>{me.user.email}</div></div>
            <button className="hq-icon-btn" title="Take the tour" aria-label="Take the tour" onClick={() => setTour(true)}><Compass /></button>
            <button className="hq-icon-btn" title="Sign out" onClick={async () => { await api("auth/logout", { json: {} }); location.href = "/"; }}><LogOut /></button>
          </div>
        </div>
      </aside>
      {menu && <div className="hq-drawer-veil" style={{ zIndex: 45 }} onClick={() => setMenu(false)} />}

      <div className="hq-main">
        <header className="hq-bar-top">
          {running && <div className="hq-sweepbar" />}
          <button className="hq-bell hq-menu-btn" onClick={() => setMenu(true)} aria-label="Open menu"><Menu /></button>
          <h1>{view === "perks" ? LOOK[plan].perks : TITLES[view]}</h1>
          <span className="hq-head-plan"><PlanTag plan={plan} short /></span>
          <div className="right">
            {me.profile && t.active && (
              <button className="hq-btn go sm" data-tour="sweep" onClick={runAgent} disabled={running} title="Scan the market for you now">
                <OrbitMark size={18} spinning={running} /> {running ? "Sweeping…" : "3sixty now"}
              </button>
            )}
            <button className="hq-bell" aria-label="Notifications" onClick={() => { go("today"); markRead(); }}>
              <Bell />{me.counts.unread > 0 && <i>{me.counts.unread > 99 ? "99+" : me.counts.unread}</i>}
            </button>
          </div>
        </header>
        <div className="hq-content">
          {me.verify?.needed && (
            <div className="hq-note" style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", borderColor: "rgba(246,200,95,.45)" }}>
              <span><b>Confirm your email to unlock your admin tools.</b> Admin and reviewer access only switches on once we know this inbox is yours.</span>
              <button className="hq-btn sm" onClick={async () => { try { await api("auth/verify/send", { json: {} }); say("Check your inbox for the confirmation link."); } catch (e) { say(e instanceof Error ? e.message : "Couldn't send the link"); } }}>Send confirmation link</button>
            </div>
          )}
          {/* After the trial, the job search needs a plan. Plan & billing (and the free Gig Desk) stay open. */}
          {locked && !["billing", "queue", "payments"].includes(view) ? <Locked me={me} go={go} /> : <>
          {view === "today" && <Today me={me} activity={activity} go={go} follow={follow} refresh={refresh} say={say} running={running} />}
          {view === "matches" && <Matches me={me} openRole={openRole} setOpenRole={setOpenRole} go={go} say={say} refresh={refresh} setResumeId={setResumeId} />}
          {view === "applications" && <Applications say={say} go={go} />}
          {view === "resumes" && <Resumes me={me} resumeId={resumeId} setResumeId={setResumeId} say={say} go={go} />}
          {view === "signals" && <Signals me={me} say={say} refresh={refresh} />}
          {view === "profile" && <ProfileView key={me.profile?.updated ?? 0} me={me} refresh={refresh} say={say} go={go} />}
          {view === "agent" && <AgentSettings me={me} refresh={refresh} say={say} runAgent={runAgent} running={running} />}
          {view === "perks" && <Perks me={me} say={say} go={go} />}
          {view === "billing" && <Billing me={me} say={say} autoPlan={initial.plan} go={go} />}
          {view === "queue" && me.user.reviewer && <ReviewQueue say={say} refresh={refresh} />}
          {view === "payments" && me.user.admin && <PaymentsAdmin say={say} refresh={refresh} />}
          </>}
        </div>
      </div>
      {tour && <Tour me={me} setMenu={setMenu} onClose={() => setTour(false)} finish={() => go(me.profile ? "matches" : "today")} />}
      {toast && <div className="hq-toast" role="status"><CheckCircle2 />{toast}</div>}
    </div>
  );
}

type Common = { me: Me; say: (m: string) => void; refresh: () => Promise<Me>; go: (v: View, extra?: Record<string, string>) => void };

/** Shown in place of the job search once the free trial has ended and no plan is active. */
function Locked({ me, go }: { me: Me; go: Common["go"] }) {
  return (
    <div className="hq-locked">
      <span className="hq-kicker">Your free trial has ended</span>
      <h2>3sixty is paused, with {fmt(me.counts.waiting)} matched roles waiting.</h2>
      <p>Pick a plan to switch your job search back on: daily matches, autopilot applications and expert CV reviews. Everything you’ve built so far is saved.</p>
      <div className="hq-locked-actions">
        <button className="hq-btn go lg" onClick={() => go("billing")}>See plans <ArrowRight /></button>
        <a className="hq-btn lg" href="/gigs"><Megaphone /> Use the Gig Desk, free</a>
      </div>
      <small>The Gig Desk stays free for every member: freelance gigs posted in the last 12 hours.</small>
    </div>
  );
}

/* ── Today ─────────────────────────────────────────────────────────────── */
const ACT_ICON: Record<string, typeof Home> = {
  match: Target, strong: Zap, applied: Send, resume: Sparkles, signal: Megaphone, agent: Bot, scan: ScanSearch, system: Bell,
};
function Today({ me, activity, go, follow, refresh, say, running }: Common & { activity: Activity[]; follow: (l: string) => void; running: boolean }) {
  const t = me.trial;
  const root = useEntrance<HTMLDivElement>(activity.length ? activity[0].id : "empty");
  if (!me.profile) return <Onboarding me={me} refresh={refresh} say={say} go={go} />;
  return (
    <div ref={root} style={{ display: "contents" }}>
      <div className="hq-hero-card hq-rise">
        <div>
          <span className="hq-kicker">{t.paid ? `${t.tierName} · always on` : t.active ? `Trial · day ${Math.min(t.days, t.days - t.daysLeft + 1)} of ${t.days}` : "Trial ended"}</span>
          <h2>{greeting()}, {firstName(me.user.name)}. {me.counts.today ? `${me.counts.today} new role${me.counts.today > 1 ? "s" : ""} today.` : "3sixty is on it."}</h2>
          <p>
            {t.active
              ? `Hunting for ${me.profile.targetTitles.slice(0, 2).join(" and ") || "your next role"} across the market. ${fmt(me.world.new_today)} new roles appeared in the last 24 hours.`
              : `${fmt(me.counts.waiting)} matched roles are waiting while 3sixty is paused. Upgrade to see them and keep hunting.`}
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {t.active ? (
              <button className="hq-btn primary" onClick={() => go("matches")}>Review matches <ArrowRight /></button>
            ) : (
              <button className="hq-btn primary" onClick={() => go("billing")}>Unlock {fmt(me.counts.waiting)} roles <ArrowRight /></button>
            )}
            <button className="hq-btn" onClick={() => go("resumes")}><Sparkles /> Expert CV review</button>
          </div>
        </div>
        <div aria-label={t.paid ? `${t.tierName} plan` : `${me.counts.delivered} of ${t.target} trial roles delivered`} style={{ justifySelf: "end", paddingBottom: running ? 26 : 0 }}>
          <RadarDial
            value={me.counts.delivered}
            target={t.paid ? null : t.target}
            scanning={running}
            caption={running ? "sweeping now" : t.paid ? `3sixty ${t.tierName}` : `of ${t.target} roles`}
            ticker={SWEEP_NAMES}
          />
        </div>
      </div>
      <PlanStrip me={me} go={(v) => go(v as View)} />
      <div className="hq-stats">
        <div className="hq-stat hq-glow" data-anim><span><Target /> Roles matched</span><b><CountUp value={me.counts.delivered} /></b><small>{fmt(me.counts.strong)} strong fits (85%+)</small></div>
        <div className="hq-stat hq-glow" data-anim><span><Send /> Applications</span><b><CountUp value={me.counts.applications} /></b><small>{me.user.autopilot ? "Autopilot on" : "Autopilot off"}</small></div>
        <div className="hq-stat hq-glow" data-anim><span><BriefcaseBusiness /> Interviews</span><b><CountUp value={me.counts.interviews} /></b><small>Track them in Applications</small></div>
        <div className="hq-stat hq-glow" data-anim><span><Megaphone /> Service signals</span><b><CountUp value={me.counts.signals} /></b><small>People asking for what you do</small></div>
      </div>
      <div className="hq-grid-2">
        <section className="hq-panel">
          <div className="hq-panel-head"><ActivityIcon style={{ width: 17, color: "var(--mint)" }} /><h2>3sixty activity</h2><div className="right"><span className="hq-chip mint"><span className="hq-dot" /> live</span></div></div>
          <div className="hq-activity">
            {activity.length ? activity.slice(0, 25).map((a) => {
              const I = ACT_ICON[a.kind] ?? Bell;
              return (
                <a key={a.id} data-anim className={`hq-act k-${a.kind}${a.read ? "" : " unread"}`} href={a.link || "#"} onClick={(e) => { e.preventDefault(); follow(a.link); }}>
                  <span className="ico"><I /></span>
                  <div><b>{a.title}</b>{a.body && <p>{a.body}</p>}</div>
                  <time>{ago(a.created)}</time>
                </a>
              );
            }) : <div className="hq-empty"><ActivityIcon /><p>3sixty’s work shows up here as it happens.</p></div>}
          </div>
        </section>
        <div style={{ display: "grid", gap: 18 }}>
          <section className="hq-panel">
            <div className="hq-panel-head"><Target style={{ width: 17, color: "var(--mint)" }} /><h2>Hunting for</h2><div className="right"><button className="hq-btn ghost sm" onClick={() => go("profile")}>Edit</button></div></div>
            <div className="hq-panel-body" style={{ display: "grid", gap: 14 }}>
              <div className="hq-reasons">{me.profile.targetTitles.map((x) => <span key={x} className="hq-chip mint">{x}</span>)}</div>
              <div style={{ fontSize: 13.5, color: "var(--muted)", display: "flex", gap: 14, flexWrap: "wrap" }}>
                <span><MapPin style={{ width: 14, verticalAlign: -2 }} /> {me.profile.locations.join(", ") || "Anywhere"}</span>
                <span><Globe2 style={{ width: 14, verticalAlign: -2 }} /> {me.profile.workMode === "any" ? "Remote or on-site" : me.profile.workMode}</span>
                <span style={{ textTransform: "capitalize" }}>{me.profile.seniority} level</span>
              </div>
            </div>
          </section>
          <section className="hq-panel">
            <div className="hq-panel-head"><Zap style={{ width: 17, color: "var(--gold)" }} /><h2>Next best moves</h2></div>
            <div className="hq-activity">
              {[
                !me.user.autopilot && { t: "Turn on autopilot", d: "Let 3sixty prepare applications for your strongest matches daily.", v: "agent" as View, i: Bot },
                me.counts.resumes === 0 && { t: "Get your 3sixty-grade CV", d: "A rewrite that wins the six-second skim and the ATS.", v: "resumes" as View, i: Sparkles },
                me.counts.signals === 0 && { t: "Do freelance work too?", d: "Tell 3sixty your services and it will find people asking for them.", v: "signals" as View, i: Megaphone },
                { t: "Review today’s strongest fits", d: "Open a match to apply or tailor your CV in one click.", v: "matches" as View, i: Target },
              ].filter(Boolean).slice(0, 3).map((x) => x && (
                <a key={x.t} className="hq-act" href="#" onClick={(e) => { e.preventDefault(); go(x.v); }}>
                  <span className="ico" style={{ color: "var(--mint)" }}><x.i /></span>
                  <div><b>{x.t}</b><p>{x.d}</p></div><ArrowRight style={{ width: 16, color: "var(--muted)" }} />
                </a>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/* ── Onboarding / CV upload ────────────────────────────────────────────── */
function CvUpload({ me, refresh, say, onDone, compact }: Omit<Common, "go"> & { onDone?: () => void; compact?: boolean }) {
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState("");
  const [step, setStep] = useState(-1);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const steps = ["Checking your file for safety on this device", "Reading your CV like a hiring manager", "Building your candidate profile", "Scanning the hiring market", "Scoring every role against your CV", "Delivering your first matches"];
  async function send(form: FormData) {
    setError("");
    setStep(0);
    setStep(1);
    const timers = [1800, 4200, 9000, 16000].map((ms, i) => window.setTimeout(() => setStep((s) => Math.max(s, i + 2)), ms));
    try {
      const r = await api<{ result: { delivered: number; pool: number } | null }>("cv", { method: "POST", body: form });
      setStep(steps.length);
      await refresh();
      say(r.result?.pool
        ? `${r.result.pool >= 100 ? "100+" : r.result.pool} roles match your CV (30–100%), all from company careers pages. ${r.result.delivered ? `Your first ${r.result.delivered} are in; more arrive every day.` : "They arrive daily on your plan."}`
        : "CV saved. 3sixty is hunting.");
      onDone?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
      setStep(-1);
    } finally {
      timers.forEach(window.clearTimeout);
    }
  }
  // The file is read and checked here, in the browser, before any byte is uploaded.
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    setStep(0);
    const local = await checkLocally(f).catch(() => ({ ok: false as const, reason: "That file couldn't be checked safely. Try exporting it to PDF." }));
    if (!local.ok) {
      setError(local.reason);
      setStep(-1);
      return;
    }
    const fd = new FormData();
    fd.append("file", f);
    if (local.text) fd.append("clientText", local.text.slice(0, 100_000));
    send(fd);
  };
  if (step >= 0)
    return (
      <div className="hq-panel hq-scan">
        {steps.map((s, i) => (
          <div key={s} className={"hq-scan-line" + (i > step ? " wait" : "")}>
            {i < step || step === steps.length ? <CheckCircle2 /> : i === step ? <LoaderCircle className="hq-spin" /> : <CheckCircle2 />}{s}
          </div>
        ))}
      </div>
    );
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {error && <div className="hq-error">{error}</div>}
      {!paste ? (
        <div
          className={"hq-drop" + (over ? " over" : "")}
          style={compact ? { padding: "28px 20px" } : undefined}
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
          role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
        >
          <Upload />
          <h3>{compact ? "Upload a new CV" : "Drop your CV here"}</h3>
          <p>PDF, Word, ODT, RTF, text or image · up to 6 MB · checked for safety on your device first</p>
          <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          <textarea className="hq-textarea" style={{ minHeight: 220 }} placeholder="Paste your full CV here…" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="hq-btn primary" disabled={text.trim().length < 200} onClick={() => { const fd = new FormData(); fd.append("text", text); send(fd); }}>Read my CV <ArrowRight /></button>
        </div>
      )}
      <button className="hq-btn ghost sm" style={{ justifySelf: "center" }} onClick={() => setPaste(!paste)}>{paste ? "Upload a file instead" : "No file handy? Paste your CV as text"}</button>
    </div>
  );
}
function Onboarding(props: Common) {
  return (
    <div style={{ maxWidth: 760, margin: "20px auto", display: "grid", gap: 22 }} className="hq-rise">
      <div>
        <span className="hq-kicker">Step 1 of 1</span>
        <h2 className="hq-h2" style={{ fontSize: 40, marginBottom: 10 }}>Hand 3sixty your CV, {firstName(props.me.user.name)}.</h2>
        <p className="hq-sub">It reads it like a seasoned hiring manager, works out the roles you should be put forward for, and delivers your first matches in about a minute.</p>
      </div>
      <CvUpload {...props} />
      <div style={{ display: "flex", gap: 20, flexWrap: "wrap", color: "var(--muted)", fontSize: 13.5 }}>
        <span><Check style={{ width: 15, color: "var(--mint)", verticalAlign: -3 }} /> Used only to find and apply to roles for you</span>
        <span><Check style={{ width: 15, color: "var(--mint)", verticalAlign: -3 }} /> Replace it anytime</span>
      </div>
    </div>
  );
}

/* ── Matches ───────────────────────────────────────────────────────────── */
function Score({ s }: { s: number }) {
  return <div className={"hq-score" + (s >= 88 ? " top" : s >= 75 ? " hi" : "")}><b>{s}%</b><span>MATCH</span></div>;
}
function Matches({ me, openRole, setOpenRole, go, say, refresh, setResumeId }: Common & { openRole: string | null; setOpenRole: (id: string | null) => void; setResumeId: (id: string) => void }) {
  const [tab, setTab] = useState<"new" | "saved" | "applied" | "dismissed">("new");
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState(false);
  const [rows, setRows] = useState<Match[] | null>(null);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const grid = useEntrance<HTMLDivElement>(rows === null ? "loading" : `${tab}:${rows.length}`);
  const load = useCallback(async (p = 0) => {
    const r = await api<{ matches: Match[]; more: boolean }>(`matches?view=${tab}&page=${p}&q=${encodeURIComponent(q)}${remote ? "&remote=1" : ""}`);
    setRows((old) => (p ? [...(old ?? []), ...r.matches] : r.matches));
    setMore(r.more);
    setPage(p);
  }, [tab, q, remote]);
  useEffect(() => {
    const t = window.setTimeout(() => load(0).catch((e) => say(e.message)), q ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [load, q, say]);
  async function mark(id: string, status: "saved" | "dismissed" | "new") {
    await api("match", { json: { role_id: id, status } });
    setRows((r) => r?.filter((x) => x.id !== id) ?? null);
    say(status === "saved" ? "Saved for later" : status === "dismissed" ? "Dismissed. 3sixty learns what you skip." : "Moved back to new");
  }
  if (!me.profile) return <Onboarding me={me} refresh={refresh} say={say} go={go} />;
  return (
    <>
      {!me.trial.active && (
        <div className="hq-note" style={{ marginBottom: 16, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ flex: 1 }}>Your trial has ended. <b>{fmt(me.counts.waiting)} more matched roles</b> are waiting.</span>
          <button className="hq-btn primary sm" onClick={() => go("billing")}>Upgrade to unlock</button>
        </div>
      )}
      <div className="hq-toolbar">
        <div className="hq-tabs">
          {(["new", "saved", "applied", "dismissed"] as const).map((x) => (
            <button key={x} className={tab === x ? "on" : ""} onClick={() => { setRows(null); setTab(x); }} style={{ textTransform: "capitalize" }}>{x}</button>
          ))}
        </div>
        <div className="hq-search"><Search /><input className="hq-input" placeholder="Filter by title, company, location" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className={"hq-btn sm" + (remote ? " primary" : "")} onClick={() => setRemote(!remote)}><Globe2 /> Remote only</button>
      </div>
      {rows === null ? (
        <div className="hq-empty"><LoaderCircle className="hq-spin" /></div>
      ) : rows.length === 0 ? (
        <div className="hq-empty">
          <Target />
          <h3>{tab === "new" ? "No new matches right now" : `Nothing ${tab} yet`}</h3>
          <p>{tab === "new" ? "3sixty re-scans the market every few hours and drops new fits here. Widen your target titles to see more." : "Roles you act on will collect here."}</p>
          {tab === "new" && <button className="hq-btn" onClick={() => go("profile")}>Adjust what I’m hunting for</button>}
        </div>
      ) : (
        <>
          <div className="hq-roles" ref={grid}>
            {rows.map((r) => (
              <div key={r.id} data-anim className="hq-role hq-glow" role="button" tabIndex={0} onClick={() => setOpenRole(r.id)} onKeyDown={(e) => e.key === "Enter" && setOpenRole(r.id)}>
                <div className="hq-role-top">
                  <span className="hq-co" style={{ background: hue(r.company) }}>{r.company.slice(0, 1)}</span>
                  <div style={{ minWidth: 0 }}><h3>{r.title}</h3><div className="co">{r.company}</div></div>
                  <Score s={r.score} />
                </div>
                <div className="hq-reasons">
                  {r.perfect && <span className="hq-chip gold" title={r.verified ? `Checked with the employer ${ago(r.verified)} ago` : undefined}><BadgeCheck style={{ width: 12 }} />100% fit · hiring now</span>}
                  {r.remote && <span className="hq-chip mint">Remote</span>}
                  <span className="hq-chip"><MapPin style={{ width: 12 }} />{r.location.length > 34 ? r.location.slice(0, 34) + "…" : r.location}</span>
                  {r.salary && <span className="hq-chip coral">{r.salary}</span>}
                </div>
                <div style={{ fontSize: 13, color: "var(--soft)", lineHeight: 1.5 }}>{r.reasons[0]}{r.reasons[1] && !r.reasons[1].startsWith("$") ? " · " + r.reasons[1] : ""}</div>
                <div className="hq-role-foot">
                  <span>{r.application ? <span className="hq-chip violet">{r.application === "sent" ? "Applied" : r.application}</span> : "Delivered " + ago(r.delivered ?? 0) + " ago"}</span>
                  <div className="acts" onClick={(e) => e.stopPropagation()}>
                    {tab !== "saved" && tab !== "applied" && <button className="hq-icon-btn" title="Save" onClick={() => mark(r.id, "saved")}><Bookmark /></button>}
                    {tab !== "dismissed" && tab !== "applied" && <button className="hq-icon-btn" title="Not for me" onClick={() => mark(r.id, "dismissed")}><X /></button>}
                    {tab === "dismissed" && <button className="hq-icon-btn" title="Restore" onClick={() => mark(r.id, "new")}><RefreshCw /></button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {more && <div style={{ textAlign: "center", marginTop: 20 }}><button className="hq-btn" onClick={() => load(page + 1)}>Load more</button></div>}
        </>
      )}
      {openRole && <RoleDrawer id={openRole} me={me} close={() => setOpenRole(null)} say={say} go={go} refresh={refresh} setResumeId={setResumeId} onApplied={() => load(0)} />}
    </>
  );
}

function RoleDrawer({ id, me, close, say, go, refresh, setResumeId, onApplied }: Common & { id: string; close: () => void; setResumeId: (id: string) => void; onApplied: () => void }) {
  const [r, setR] = useState<Match | null>(null);
  const [busy, setBusy] = useState<"" | "apply" | "cv" | "tailor-human">("");
  const [letter, setLetter] = useState<{ status: string; letter: string } | null>(null);
  useEffect(() => {
    api<Match>("role?id=" + encodeURIComponent(id)).then(setR).catch((e) => { say(e.message); close(); });
  }, [id, say, close]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [close]);
  async function apply() {
    setBusy("apply");
    try {
      const out = await api<{ status: string; letter: string }>("apply", { json: { role_id: id } });
      setLetter(out);
      say(out.status === "sent" ? "Application sent to the hiring team" : "Application prepared. Submit it on the employer’s page.");
      onApplied();
      refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : "Couldn't apply");
    } finally {
      setBusy("");
    }
  }
  const [checking, setChecking] = useState(false);
  async function tailor() {
    setBusy("cv");
    say("3sixty is tailoring your CV for this role…");
    try {
      const out = await api<{ id: string }>("resume", { json: { role_id: id } });
      setResumeId(out.id);
      go("resumes", { id: out.id });
    } catch (e) {
      say(e instanceof Error ? e.message : "Couldn't write the CV");
      setBusy("");
    }
  }
  return (
    <>
      <div className="hq-drawer-veil" onClick={close} />
      <aside className="hq-drawer" role="dialog" aria-modal="true">
        {!r ? <div className="hq-empty"><LoaderCircle className="hq-spin" /></div> : (
          <>
            <div className="hq-drawer-head">
              <button className="hq-icon-btn hq-close" onClick={close} aria-label="Close"><X /></button>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <span className="hq-co" style={{ background: hue(r.company) }}>{r.company.slice(0, 1)}</span>
                <div><b>{r.company}</b><div style={{ fontSize: 13, color: "var(--muted)" }}>{r.department || r.kind}</div></div>
              </div>
              <h2>{r.title}</h2>
              <div className="hq-reasons">
                <span className="hq-chip mint">{r.score}% match</span>
                {r.remote && <span className="hq-chip">Remote</span>}
                <span className="hq-chip"><MapPin style={{ width: 12 }} />{r.location}</span>
                {r.salary && <span className="hq-chip coral">{r.salary}</span>}
                {r.posted > 0 && <span className="hq-chip">Posted {ago(r.posted)} ago</span>}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 18, flexWrap: "wrap" }}>
                <button className="hq-btn primary" onClick={apply} disabled={!!busy || !me.trial.active || r.status === "applied"}>
                  {busy === "apply" ? <LoaderCircle className="hq-spin" /> : <Send />}{r.status === "applied" ? "Applied" : r.contact_email && me.user.email_apply && me.features.mail ? "Apply for me" : "Prepare my application"}
                </button>
                <button className="hq-btn go" onClick={() => setChecking(true)} disabled={!me.profile}><ScanSearch /> Check my CV for this job</button>
                {(me.trial.limits?.tailorsPerMonth ?? 0) > 0 && me.trial.active && (
                  <button className="hq-btn" disabled={!!busy} onClick={async () => {
                    setBusy("tailor-human");
                    try {
                      const fd = new FormData(); fd.append("kind", "tailor"); fd.append("role_id", r.id);
                      await api("review", { body: fd });
                      say("Sent to 3sixty. Your CV tailored for this job is on its way.");
                    } catch (e) { say(e instanceof Error ? e.message : "Couldn't send the request"); } finally { setBusy(""); }
                  }}>{busy === "tailor-human" ? <LoaderCircle className="hq-spin" /> : <UserCheck />} Have 3sixty tailor my CV</button>
                )}
                {(me.trial.limits?.tailorsPerMonth ?? 0) === 0 && me.trial.active && <LockedFeature label="Have 3sixty tailor my CV" plan="headhunter" go={(v, x) => go(v as View, x)} />}
                <button className="hq-btn" onClick={tailor} disabled={!!busy || !me.trial.active}>{busy === "cv" ? <LoaderCircle className="hq-spin" /> : <Sparkles />} Tailor my CV</button>
                <a className="hq-btn ghost" href={r.url} target="_blank" rel="noreferrer noopener">Employer page <ExternalLink /></a>
              </div>
            </div>
            <div className="hq-drawer-body">
              {checking && <CvCheck roleId={r.id} title={`${r.title} · ${r.company}`} onClose={() => setChecking(false)} say={say} />}
              {letter && (
                <div style={{ display: "grid", gap: 12 }}>
                  <div className="hq-note">{letter.status === "sent" ? "Sent. Your cover letter and CV went to the hiring team, and replies will come to your email." : "Ready. Copy the cover letter, then submit on the employer’s application page with your CV."}</div>
                  <div className="hq-letter">{letter.letter}</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="hq-btn sm" onClick={() => { navigator.clipboard.writeText(letter.letter); say("Cover letter copied"); }}>Copy letter</button>
                    {letter.status !== "sent" && <a className="hq-btn primary sm" href={r.apply_url || r.url} target="_blank" rel="noreferrer noopener">Open application <ExternalLink /></a>}
                  </div>
                </div>
              )}
              <div><h4>Why 3sixty picked this</h4><div className="hq-why">{r.reasons.map((x) => <div key={x}><Check />{x}</div>)}</div></div>
              {r.detail && <div><h4>About the role</h4><div className="hq-detail">{r.detail}</div></div>}
            </div>
          </>
        )}
      </aside>
    </>
  );
}

/* ── Applications ──────────────────────────────────────────────────────── */
const COLUMNS: { id: string; label: string; statuses: Application["status"][] }[] = [
  { id: "ready", label: "Ready to submit", statuses: ["prepared"] },
  { id: "applied", label: "Applied", statuses: ["sent", "submitted"] },
  { id: "interview", label: "Interviewing", statuses: ["interview"] },
  { id: "offer", label: "Offer", statuses: ["offer"] },
  { id: "closed", label: "Closed", statuses: ["rejected"] },
];
function Applications({ say, go }: { say: (m: string) => void; go: (v: View) => void }) {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [letter, setLetter] = useState<Application | null>(null);
  useEffect(() => { api<{ applications: Application[] }>("applications").then((r) => setApps(r.applications)).catch((e) => say(e.message)); }, [say]);
  async function move(a: Application, status: Application["status"]) {
    setApps((x) => x?.map((y) => (y.id === a.id ? { ...y, status, updated: Date.now() } : y)) ?? null);
    await api("application", { json: { id: a.id, status } }).catch((e) => say(e.message));
    if (status === "interview") say("Interview! Tailor your CV for it in the CV studio.");
  }
  if (!apps) return <div className="hq-empty"><LoaderCircle className="hq-spin" /></div>;
  if (!apps.length)
    return (
      <div className="hq-empty">
        <Send /><h3>No applications yet</h3>
        <p>Open any match and choose “Prepare my application”, or switch on autopilot and 3sixty will do it for you every day.</p>
        <button className="hq-btn primary" onClick={() => go("matches")}>Go to matches</button>
      </div>
    );
  return (
    <>
      <div className="hq-kanban">
        {COLUMNS.map((c) => {
          const list = apps.filter((a) => c.statuses.includes(a.status));
          return (
            <div key={c.id} className="hq-col">
              <h3>{c.label}<span>{list.length}</span></h3>
              {list.map((a) => (
                <div key={a.id} className="hq-app-card">
                  <b>{a.title}</b>
                  <span>{a.company} · {a.by_agent ? "by 3sixty" : "by you"} · {ago(a.updated)} ago</span>
                  <div className="row">
                    <select value={a.status} onChange={(e) => move(a, e.target.value as Application["status"])} aria-label="Status">
                      <option value="prepared">Ready to submit</option><option value="submitted">I submitted it</option><option value="sent">Sent by email</option>
                      <option value="interview">Interviewing</option><option value="offer">Offer</option><option value="rejected">Closed</option>
                    </select>
                    <button className="hq-icon-btn" title="Cover letter" onClick={() => setLetter(a)}><FileText /></button>
                    <a className="hq-icon-btn" title="Employer page" href={a.url} target="_blank" rel="noreferrer noopener"><ExternalLink /></a>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {letter && (
        <>
          <div className="hq-drawer-veil" onClick={() => setLetter(null)} />
          <aside className="hq-drawer">
            <div className="hq-drawer-head"><button className="hq-icon-btn hq-close" onClick={() => setLetter(null)}><X /></button><span className="hq-kicker">Cover letter</span><h2>{letter.title}</h2><div style={{ color: "var(--muted)" }}>{letter.company}</div></div>
            <div className="hq-drawer-body">
              <div className="hq-letter">{letter.cover_letter}</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="hq-btn" onClick={() => { navigator.clipboard.writeText(letter.cover_letter); say("Copied"); }}>Copy</button>
                <a className="hq-btn primary" href={letter.url} target="_blank" rel="noreferrer noopener">Open application <ExternalLink /></a>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}

/* ── CV studio ─────────────────────────────────────────────────────────── */
function Paper({ d }: { d: ResumeDoc }) {
  return (
    <article className="hq-paper">
      <h1>{d.name}</h1>
      <div className="headline">{d.headline}</div>
      <div className="contact">{d.contact.map((c) => <span key={c}>{c}</span>)}</div>
      {d.summary && <><h2>Profile</h2><p>{d.summary}</p></>}
      {d.highlights.length > 0 && <><h2>Selected achievements</h2><ul>{d.highlights.map((h) => <li key={h}>{h}</li>)}</ul></>}
      {d.experience.length > 0 && <><h2>Experience</h2>{d.experience.map((e, i) => (
        <div className="job" key={i}>
          <div className="job-h"><b>{e.title}{e.company ? ` · ${e.company}` : ""}</b><span>{[e.start, e.end].filter(Boolean).join(" – ")}{e.location ? ` · ${e.location}` : ""}</span></div>
          <ul>{e.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>
        </div>
      ))}</>}
      {d.skills.some((s) => s.items.length) && <><h2>Skills</h2><div className="skills">{d.skills.filter((s) => s.items.length).map((s) => <div key={s.group}><b>{s.group}:</b> {s.items.join(" · ")}</div>)}</div></>}
      {d.education.length > 0 && <><h2>Education</h2>{d.education.map((e, i) => <p key={i} style={{ margin: "4px 0" }}><b>{e.degree}</b>{e.school ? `, ${e.school}` : ""}{e.year ? ` · ${e.year}` : ""}</p>)}</>}
      {d.certifications.length > 0 && <><h2>Certifications</h2><p>{d.certifications.join(" · ")}</p></>}
    </article>
  );
}
function Resumes({ me, resumeId, setResumeId, say, go }: Omit<Common, "refresh"> & { resumeId: string | null; setResumeId: (id: string) => void }) {
  const [list, setList] = useState<Resume[] | null>(null);
  const [doc, setDoc] = useState<Resume | null>(null);
  const [busy, setBusy] = useState(false);
  const loadList = useCallback(() => api<{ resumes: Resume[] }>("resumes").then((r) => { setList(r.resumes); return r.resumes; }), []);
  useEffect(() => {
    loadList().then((l) => { if (!resumeId && l[0]) setResumeId(l[0].id); }).catch((e) => say(e.message));
  }, [loadList, resumeId, setResumeId, say]);
  useEffect(() => {
    if (resumeId) api<Resume>("resume?id=" + resumeId).then(setDoc).catch(() => setDoc(null));
  }, [resumeId]);
  async function master() {
    setBusy(true);
    say("3sixty is rewriting your CV. This takes about a minute…");
    try {
      const r = await api<{ id: string }>("resume", { json: {} });
      await loadList();
      setResumeId(r.id);
    } catch (e) {
      say(e instanceof Error ? e.message : "Couldn't write the CV");
    } finally {
      setBusy(false);
    }
  }
  if (!me.profile) return <div className="hq-empty"><FileText /><h3>Upload your CV first</h3><button className="hq-btn primary" onClick={() => go("profile")}>Upload CV</button></div>;
  return (
    <div style={{ display: "grid", gap: 18 }}>
    <ExpertReview me={me} say={say} />
    <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 8 }}>
      <h2 style={{ margin: 0, fontSize: 17 }}>Instant drafts</h2>
      <span style={{ color: "var(--muted)", fontSize: 13.5 }}>Automatic versions you can use right away while your expert review is in progress.</span>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 280px) 1fr", gap: 18, alignItems: "start" }} className="hq-studio">
      <section className="hq-panel">
        <div className="hq-panel-head"><h2>Your CVs</h2></div>
        <div className="hq-panel-body" style={{ display: "grid", gap: 10 }}>
          <button className="hq-btn primary" onClick={master} disabled={busy || !me.trial.active}>{busy ? <LoaderCircle className="hq-spin" /> : <Sparkles />} {busy ? "Writing…" : "New instant draft"}</button>
          <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0, lineHeight: 1.5 }}>Want one tailored to a role? Open a match and choose “Tailor my CV”.</p>
          {!me.features.ai && <div className="hq-note" style={{ fontSize: 12.5 }}>AI writer not connected: drafts use a structured template.</div>}
        </div>
        <div className="hq-activity">
          {(list ?? []).map((r) => (
            <a key={r.id} href="#" className="hq-act" style={resumeId === r.id ? { background: "var(--surface-2)" } : undefined} onClick={(e) => { e.preventDefault(); setResumeId(r.id); }}>
              <span className="ico" style={{ color: "var(--coral)" }}><FileText /></span>
              <div><b style={{ fontSize: 13.5 }}>{r.title}</b><p>{r.ai ? "3sixty rewrite" : "Template draft"}</p></div>
              <time>{ago(r.created)}</time>
            </a>
          ))}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from an API route */}
          <a className="hq-act" href="/api/hq/cv" download><span className="ico"><Upload /></span><div><b style={{ fontSize: 13.5 }}>Original upload</b><p>{me.profile.cv_name}</p></div></a>
        </div>
      </section>
      <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
        {doc?.doc ? (
          <>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button className="hq-btn sm" onClick={() => window.print()}><Printer /> Print / save as PDF</button>
            </div>
            {doc.doc.coaching.length > 0 && (
              <div className="hq-coach"><b>3SIXTY’S NOTES · private to you</b>{doc.doc.coaching.map((c) => <div key={c}>• {c}</div>)}</div>
            )}
            <Paper d={doc.doc} />
          </>
        ) : (
          <div className="hq-panel hq-empty"><Sparkles /><h3>Your best CV is one click away</h3><p>A rewrite built on 25 years of hiring know-how: outcome-led bullets, ATS-safe structure, nothing invented.</p></div>
        )}
      </div>
      <style>{`@media (max-width: 900px) { .hq-studio { grid-template-columns: 1fr !important; } }`}</style>
    </div>
    </div>
  );
}

/* ── Service signals ───────────────────────────────────────────────────── */
function Signals({ me, say, refresh }: Omit<Common, "go">) {
  const [data, setData] = useState<{ services: Service[]; signals: Signal[] } | null>(null);
  const [label, setLabel] = useState("");
  const [kw, setKw] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<{ services: Service[]; signals: Signal[] }>("signals").then(setData), []);
  useEffect(() => { load().catch((e) => say(e.message)); }, [load, say]);
  const byId = useMemo(() => Object.fromEntries((data?.services ?? []).map((s) => [s.id, s.label])), [data]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ found: number }>("service", { json: { label, keywords: kw.split(",").map((k) => k.trim()).filter(Boolean) } });
      setLabel(""); setKw("");
      say(r.found ? `Found ${r.found} people asking for this already` : "Watching. You'll be alerted when someone asks.");
      await load(); refresh();
    } catch (err) { say(err instanceof Error ? err.message : "Couldn't add"); } finally { setBusy(false); }
  }
  async function status(s: Signal, st: Signal["status"]) {
    await api("signal", { json: { id: s.id, status: st } });
    setData((d) => d && { ...d, signals: st === "dismissed" ? d.signals.filter((x) => x.id !== s.id) : d.signals.map((x) => (x.id === s.id ? { ...x, status: st } : x)) });
    refresh();
  }
  if (!data) return <div className="hq-empty"><LoaderCircle className="hq-spin" /></div>;
  return (
    <div className="hq-grid-2" style={{ gridTemplateColumns: "1fr 1.3fr" }}>
      <div style={{ display: "grid", gap: 18 }}>
        <section className="hq-panel">
          <div className="hq-panel-head"><Megaphone style={{ width: 17, color: "var(--violet)" }} /><h2>What do you offer?</h2></div>
          <form className="hq-panel-body" style={{ display: "grid", gap: 14 }} onSubmit={add}>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 14, lineHeight: 1.55 }}>3sixty watches public posts for people asking for your service, and alerts you so you can reach out first.</p>
            <label className="hq-label">Service<input className="hq-input" placeholder="e.g. Brand design" value={label} onChange={(e) => setLabel(e.target.value)} required minLength={2} maxLength={80} /></label>
            <label className="hq-label">Keywords people would use (comma separated)<input className="hq-input" placeholder="brand designer, logo designer, branding" value={kw} onChange={(e) => setKw(e.target.value)} required /></label>
            <button className="hq-btn primary" disabled={busy || data.services.length >= 5}>{busy ? <LoaderCircle className="hq-spin" /> : <Plus />} Watch for this</button>
          </form>
        </section>
        {data.services.length > 0 && (
          <section className="hq-panel">
            <div className="hq-panel-head"><h2>Watching</h2></div>
            <div className="hq-panel-body" style={{ display: "grid", gap: 12 }}>
              {data.services.map((s) => (
                <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <div style={{ flex: 1 }}><b>{s.label}</b><div className="hq-reasons" style={{ marginTop: 6 }}>{s.keywords.map((k) => <span key={k} className="hq-chip violet">{k}</span>)}</div></div>
                  <button className="hq-icon-btn" title="Stop watching" onClick={async () => { await api("service/delete", { json: { id: s.id } }); load(); }}><Trash2 /></button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      <section className="hq-panel">
        <div className="hq-panel-head"><h2>People looking for your services</h2>
          <div className="right">{data.services.length > 0 && me.trial.active && <button className="hq-btn sm" onClick={async () => { setBusy(true); try { const r = await api<{ found: number }>("signals/scan", { json: {} }); say(r.found ? `${r.found} new signals` : "No new posts yet"); await load(); } finally { setBusy(false); } }} disabled={busy}><RefreshCw /> Scan now</button>}</div>
        </div>
        <div className="hq-activity">
          {data.signals.length ? data.signals.map((s) => (
            <div key={s.id} className="hq-act k-signal" style={{ gridTemplateColumns: "34px 1fr" }}>
              <span className="ico"><Megaphone /></span>
              <div>
                <b>{s.author} <span style={{ color: "var(--muted)", fontWeight: 400, fontSize: 13 }}>· {ago(s.posted)} ago · {byId[s.service_id]}</span></b>
                <p style={{ color: "var(--soft)" }}>“{s.text.length > 360 ? s.text.slice(0, 360) + "…" : s.text}”</p>
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <a className="hq-btn primary sm" href={s.url} target="_blank" rel="noreferrer noopener" onClick={() => status(s, "contacted")}>{s.status === "contacted" ? "Opened" : "Go to post"} <ExternalLink /></a>
                  <button className="hq-btn ghost sm" onClick={() => status(s, "dismissed")}>Dismiss</button>
                </div>
              </div>
            </div>
          )) : <div className="hq-empty"><Megaphone /><p>{data.services.length ? "No one has asked yet this week. 3sixty keeps watching and will alert you." : "Add a service and 3sixty starts listening."}</p></div>}
        </div>
      </section>
    </div>
  );
}

/* ── Profile ───────────────────────────────────────────────────────────── */
function ChipEditor({ label, values, onChange, placeholder }: { label: string; values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [v, setV] = useState("");
  const add = () => { const s = v.trim(); if (s && !values.includes(s)) onChange([...values, s]); setV(""); };
  return (
    <div className="hq-label">{label}
      <div className="hq-reasons">{values.map((x) => <span key={x} className="hq-chip mint">{x}<button type="button" aria-label={"Remove " + x} onClick={() => onChange(values.filter((y) => y !== x))}><X /></button></span>)}</div>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="hq-input" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" className="hq-btn" onClick={add}><Plus /></button>
      </div>
    </div>
  );
}
/** CV + cover letter = application-ready: only 100% fits, verified as hiring, up to 10 a day. */
function ReadyPanel({ me, refresh, say }: { me: Me; refresh: () => Promise<Me>; say: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  async function send(fd: FormData) {
    setBusy(true);
    try { await api("cover-letter", { body: fd }); await refresh(); setOpen(false); setText(""); say(fd.get("clear") ? "Cover letter removed" : "Cover letter saved. You're application-ready."); }
    catch (e) { say(e instanceof Error ? e.message : "Couldn't save the cover letter"); } finally { setBusy(false); }
  }
  async function upload(f: File) {
    const local = await checkLocally(f).catch(() => ({ ok: false as const, reason: "That file couldn't be checked safely. Try exporting it to PDF." }));
    if (!local.ok) return say(local.reason);
    const fd = new FormData(); fd.append("file", f); if (local.text) fd.append("clientText", local.text.slice(0, 50_000));
    await send(fd);
  }
  const steps = [
    { done: !!me.profile, label: "CV on file", hint: me.profile ? me.profile.cv_name : "Upload your CV" },
    { done: me.ready, label: "Cover letter", hint: me.cover ? me.cover.name : me.ready ? "Written with 3sixty" : "Upload yours, or have 3sixty write one for a role" },
  ];
  return (
    <section className={"hq-panel hq-ready" + (me.ready ? " on" : "")} style={{ gridColumn: "1 / -1" }}>
      <div className="hq-ready-main">
        <span className="hq-ready-icon">{me.ready ? <BadgeCheck /> : <Target />}</span>
        <div>
          <h2>{me.ready ? "You’re application-ready" : "Get application-ready"}</h2>
          <p>{me.ready
            ? `Your CV and cover letter are on file. Every day 3sixty sends up to ${me.daily} roles that match 30–100% of your CV, best fits first, each checked with the employer as hiring right now.`
            : `Add a cover letter so every application is ready to send. 3sixty adapts it for each role, and keeps sending up to ${me.daily} still-hiring roles a day that match 30–100% of your CV.`}</p>
          <div className="hq-ready-steps">{steps.map((s) => <span key={s.label} className={s.done ? "done" : ""}>{s.done ? <CheckCircle2 /> : <Clock />}<b>{s.label}</b><small>{s.hint}</small></span>)}</div>
        </div>
        <div className="hq-ready-acts">
          <button className="hq-btn sm" onClick={() => fileRef.current?.click()} disabled={busy || !me.profile}>{busy ? <LoaderCircle className="hq-spin" /> : <Upload />} {me.cover ? "Replace cover letter" : "Upload cover letter"}</button>
          <button className="hq-btn ghost sm" onClick={() => setOpen(!open)} disabled={!me.profile}>Paste instead</button>
          {me.cover && <button className="hq-btn ghost sm" onClick={() => { const fd = new FormData(); fd.append("clear", "1"); void send(fd); }}>Remove</button>}
        </div>
      </div>
      {open && (
        <div className="hq-panel-body" style={{ display: "grid", gap: 10 }}>
          <textarea className="hq-input" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your cover letter. 3sixty adapts it for each role you apply to." />
          <button className="hq-btn primary sm" style={{ justifySelf: "start" }} disabled={busy || text.trim().length < 120} onClick={() => { const fd = new FormData(); fd.append("text", text); void send(fd); }}><Check /> Save cover letter</button>
        </div>
      )}
      <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.doc,.txt,.rtf,.odt,.md" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
    </section>
  );
}

function ProfileView({ me, refresh, say, go }: Common) {
  const [p, setP] = useState(me.profile);
  const [busy, setBusy] = useState(false);
  if (!me.profile || !p) return <Onboarding me={me} refresh={refresh} say={say} go={go} />;
  async function save() {
    setBusy(true);
    try {
      const r = await api<{ result: { delivered: number } | null }>("profile", { json: { targetTitles: p!.targetTitles, skills: p!.skills, locations: p!.locations, workMode: p!.workMode, seniority: p!.seniority } });
      await refresh();
      say(r.result?.delivered ? `Saved. ${r.result.delivered} new roles fit your updated profile.` : "Saved. 3sixty re-scored every role.");
    } catch (e) { say(e instanceof Error ? e.message : "Couldn't save"); } finally { setBusy(false); }
  }
  return (
    <div className="hq-grid-2">
      <ReadyPanel me={me} refresh={refresh} say={say} />
      <section className="hq-panel">
        <div className="hq-panel-head"><Target style={{ width: 17, color: "var(--mint)" }} /><h2>What 3sixty hunts for</h2><div className="right"><button className="hq-btn primary sm" onClick={save} disabled={busy}>{busy ? <LoaderCircle className="hq-spin" /> : <Check />} Save & re-score</button></div></div>
        <div className="hq-panel-body" style={{ display: "grid", gap: 20 }}>
          <ChipEditor label="Target job titles" values={p.targetTitles} onChange={(v) => setP({ ...p, targetTitles: v.slice(0, 8) })} placeholder="e.g. Product Designer" />
          <ChipEditor label="Skills" values={p.skills} onChange={(v) => setP({ ...p, skills: v.slice(0, 40) })} placeholder="e.g. Figma" />
          <ChipEditor label="Locations you’d work in" values={p.locations} onChange={(v) => setP({ ...p, locations: v.slice(0, 8) })} placeholder="e.g. Lagos, London" />
          <div className="hq-form-grid">
            <label className="hq-label">Work mode
              <select className="hq-select" value={p.workMode} onChange={(e) => setP({ ...p, workMode: e.target.value as Profile["workMode"] })}>
                <option value="any">Remote or on-site</option><option value="remote">Remote only</option><option value="hybrid">Hybrid</option><option value="onsite">On-site</option>
              </select>
            </label>
            <label className="hq-label">Seniority
              <select className="hq-select" value={p.seniority} onChange={(e) => setP({ ...p, seniority: e.target.value as Profile["seniority"] })}>
                <option value="entry">Entry</option><option value="mid">Mid-level</option><option value="senior">Senior</option><option value="lead">Lead / Staff</option><option value="executive">Executive</option>
              </select>
            </label>
          </div>
        </div>
      </section>
      <div style={{ display: "grid", gap: 18 }}>
        <section className="hq-panel">
          <div className="hq-panel-head"><FileText style={{ width: 17, color: "var(--coral)" }} /><h2>Your CV</h2></div>
          <div className="hq-panel-body" style={{ display: "grid", gap: 14 }}>
            <div style={{ fontSize: 14 }}><b>{me.profile.cv_name}</b><div style={{ color: "var(--muted)", fontSize: 13, marginTop: 3 }}>Read {ago(me.profile.updated)} ago · {me.profile.ai ? "by 3sixty AI" : "by 3sixty"}</div></div>
            <CvUpload me={me} refresh={refresh} say={say} compact />
          </div>
        </section>
        <section className="hq-panel">
          <div className="hq-panel-head"><h2>How 3sixty sees you</h2></div>
          <div className="hq-panel-body" style={{ display: "grid", gap: 8, fontSize: 14, color: "var(--soft)", lineHeight: 1.55 }}>
            <b style={{ color: "var(--text)", fontSize: 16 }}>{me.profile.name || me.user.name}</b>
            <span>{me.profile.headline}</span>
            {me.profile.summary && <p style={{ margin: 0, color: "var(--muted)" }}>{me.profile.summary}</p>}
            <span style={{ color: "var(--muted)" }}>{me.profile.years ? `${me.profile.years} years’ experience · ` : ""}{me.profile.experience.length} roles on file</span>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ── Agent settings ────────────────────────────────────────────────────── */
function AgentSettings({ me, refresh, say, runAgent, running }: Omit<Common, "go"> & { runAgent: () => void; running: boolean }) {
  const [s, setS] = useState(me.user);
  const [perm, setPerm] = useState<string>(typeof Notification !== "undefined" ? Notification.permission : "unsupported");
  async function save(patch: Partial<Me["user"]>) {
    const next = { ...s, ...patch };
    setS(next);
    try {
      await api("settings", { json: patch });
      refresh();
    } catch (e) { say(e instanceof Error ? e.message : "Couldn't save"); }
  }
  return (
    <div style={{ display: "grid", gap: 18, maxWidth: 900 }}>
      <section className="hq-panel">
        <div className="hq-panel-head"><Bot style={{ width: 17, color: "var(--mint)" }} /><h2>Autopilot</h2></div>
        <div className="hq-toggle"><div><b>Apply for me automatically</b><p>Each day 3sixty prepares tailored cover letters for your strongest new matches. Where the employer takes email applications, it can send them for you.</p></div><button className={"hq-switch" + (s.autopilot ? " on" : "")} aria-pressed={s.autopilot} aria-label="Autopilot" onClick={() => save({ autopilot: !s.autopilot })} /></div>
        <div className="hq-toggle"><div><b>Only roles scoring at least</b><p>3sixty won’t touch anything below this match score.</p></div><div className="hq-range"><input type="range" min={60} max={98} value={s.autopilot_min} onChange={(e) => setS({ ...s, autopilot_min: +e.target.value })} onMouseUp={() => save({ autopilot_min: s.autopilot_min })} onTouchEnd={() => save({ autopilot_min: s.autopilot_min })} onKeyUp={() => save({ autopilot_min: s.autopilot_min })} /><b>{s.autopilot_min}%</b></div></div>
        <div className="hq-toggle"><div><b>Daily application limit</b><p>Quality over volume. Your plan allows up to {me.trial.limits?.autopilotPerDay ?? 5} a day{(me.trial.limits?.autopilotPerDay ?? 0) < 25 ? ` (Full 360: 25)` : ""}.</p></div><div className="hq-range"><input type="range" min={1} max={Math.max(1, me.trial.limits?.autopilotPerDay ?? 5)} value={Math.min(s.daily_cap, me.trial.limits?.autopilotPerDay ?? 5)} onChange={(e) => setS({ ...s, daily_cap: +e.target.value })} onMouseUp={() => save({ daily_cap: s.daily_cap })} onTouchEnd={() => save({ daily_cap: s.daily_cap })} onKeyUp={() => save({ daily_cap: s.daily_cap })} /><b>{Math.min(s.daily_cap, me.trial.limits?.autopilotPerDay ?? 5)}/day</b></div></div>
        <div className="hq-toggle"><div><b>Send email applications on my behalf</b><p>{me.features.mail ? `When a posting lists an application email, 3sixty sends your cover letter and CV from 3sixty with replies going to ${me.user.email}.` : "Email sending isn’t configured on this workspace yet, so applications are prepared for you to submit."}</p></div><button className={"hq-switch" + (s.email_apply ? " on" : "")} aria-pressed={s.email_apply} aria-label="Email applications" disabled={!me.features.mail} onClick={() => save({ email_apply: !s.email_apply })} /></div>
      </section>
      <section className="hq-panel">
        <div className="hq-panel-head"><Bell style={{ width: 17, color: "var(--coral)" }} /><h2>Alerts</h2></div>
        <div className="hq-toggle"><div><b>Desktop notifications</b><p>Get a ping the moment a strong match lands or someone asks for your service, while 3sixty is open in a tab.</p></div>
          {perm === "granted" ? <span className="hq-chip mint">On</span> : perm === "unsupported" ? <span className="hq-chip">Not supported</span> : <button className="hq-btn sm" onClick={async () => setPerm(await Notification.requestPermission())}>Enable</button>}
        </div>
        <div className="hq-toggle"><div><b>Daily summary in the app</b><p>A daily round-up of new roles and 3sixty activity.</p></div><button className={"hq-switch" + (s.digest ? " on" : "")} aria-pressed={s.digest} aria-label="Daily summary" onClick={() => save({ digest: !s.digest })} /></div>
      </section>
      <section className="hq-panel">
        <div className="hq-panel-head"><ScanSearch style={{ width: 17, color: "var(--sky)" }} /><h2>Coverage</h2><div className="right"><button className="hq-btn sm" onClick={runAgent} disabled={running || !me.trial.active}><OrbitMark size={16} spinning={running} /> {running ? "Sweeping…" : "3sixty now"}</button></div></div>
        <div className="hq-stats" style={{ padding: 20, marginBottom: 0 }}>
          <div className="hq-stat"><span>Open roles</span><b>{fmt(me.world.open_roles)}</b><small>tracked right now</small></div>
          <div className="hq-stat"><span>New in 24h</span><b>{fmt(me.world.new_today)}</b><small>fresh roles</small></div>
          <div className="hq-stat"><span>Your last sweep</span><b style={{ fontSize: 22 }}>{me.user.agent_run ? ago(me.user.agent_run) + " ago" : "—"}</b><small>runs automatically</small></div>
        </div>
      </section>
    </div>
  );
}

/* ── Plan perks / concierge ─────────────────────────────────────────────── */
function Perks({ me, say, go }: Pick<Common, "me" | "say" | "go">) {
  const plan = planOf(me.trial.plan);
  const head: Record<string, [string, string]> = {
    trial: ["Your Launch trial", "One expert CV review is included in your trial. Here’s what each plan adds when you’re ready."],
    hunter: ["Your Launch perks", "Your monthly expert review lives here. Orbit and Full 360 add tailoring by 3sixty, LinkedIn help, a career call and interview prep."],
    headhunter: ["Your Orbit perks", "Two expert reviews, CVs tailored by 3sixty for two jobs and a LinkedIn review, every 30 days."],
    executive: ["Your Full 360 concierge", "Unlimited expert reviews in 12 hours, five CVs tailored by 3sixty, LinkedIn review and rewrite, a monthly 1:1 call and prep notes for every interview."],
    expired: ["Plans", "Pick a plan to switch 3sixty back on."],
  };
  return (
    <div style={{ display: "grid", gap: 18, maxWidth: 1000 }}>
      <div className={"hq-perks-hero " + LOOK[plan].cls}>
        <PlanTag plan={plan} />
        <h2>{head[plan][0]}</h2>
        <p>{head[plan][1]}</p>
      </div>
      {me.trial.active && <PlanBenefits say={say} go={(v) => go(v)} />}
      <PlanMatrix current={plan} go={(v, x) => go(v as View, x)} />
    </div>
  );
}

/* ── Billing ───────────────────────────────────────────────────────────── */
type Tier = { id: string; name: string; price: number; tagline: string; featured?: boolean; benefits: string[] };
// Drop ?plan= from the address so a reload doesn't reopen checkout.
const history_replace = () => window.history.replaceState(null, "", "/jobs?view=billing");
function Billing({ me, say, autoPlan, go }: { me: Me; say: (m: string) => void; autoPlan?: string; go: Common["go"] }) {
  const [busy, setBusy] = useState("");
  const [history, setHistory] = useState<PaymentRow[]>([]);
  const [selected, setSelected] = useState("");
  const transferPanel = useRef<HTMLDivElement>(null);
  const pending = history.filter(p => p.method === "grey" && p.status === "pending");
  const payment = selected ? pending.find(p => p.id === selected) : pending[0];
  const t = me.trial;
  const load = useCallback(() => api<{ payments: PaymentRow[] }>("payments")
    .then(result => setHistory(result.payments)), []);
  useEffect(() => { load().catch(e => say(e.message)); }, [load, say, t.paidUntil]);
  useEffect(() => {
    if (!pending.length) return;
    const timer = window.setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 12000);
    return () => window.clearInterval(timer);
  }, [load, pending.length]);
  function openTransfer(id: string) {
    setSelected(id);
    requestAnimationFrame(() => transferPanel.current?.scrollIntoView({ block: "start" }));
  }
  async function checkout(tier: Tier) {
    setBusy(tier.id);
    try {
      const row = await api<PaymentRow>("billing/pay", { json: { tier: tier.id } });
      setHistory(rows => [row, ...rows.filter(p => p.id !== row.id)]);
      openTransfer(row.id);
    } catch (e) {
      say(e instanceof Error ? e.message : "Payments unavailable");
    } finally { setBusy(""); }
  }
  // Arriving from "Get Orbit/Full 360" on the landing page: go straight to checkout once.
  const autoStarted = useRef(false);
  useEffect(() => {
    const tier = (TIERS as Tier[]).find((x) => x.id === autoPlan);
    if (!tier || autoStarted.current || !me.features.billing || (t.paid && t.plan === tier.id)) return;
    autoStarted.current = true;
    history_replace();
    void checkout(tier);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlan]);
  return (
    <div className="hq-billing">
      <div className="hq-hero-card">
        <div>
          <span className="hq-kicker">Current plan</span>
          <h2>{t.paid ? `3sixty ${t.tierName}` : t.active ? "Free trial" : "Trial ended"}</h2>
          <p style={{ margin: 0 }}>
            {t.paid ? `Active until ${new Date(t.paidUntil).toDateString()} (${t.daysLeft} day${t.daysLeft === 1 ? "" : "s"} left). Renew any time: new days are added to the end.`
              : t.active ? `${t.daysLeft} day${t.daysLeft === 1 ? "" : "s"} left. ${fmt(me.counts.delivered)} of ${t.target} trial roles delivered so far.`
                : `3sixty is paused with ${fmt(me.counts.waiting)} matched roles waiting. Pick a plan to pick up where you left off.`}
          </p>
        </div>
        <span className="hq-chip mint"><Landmark style={{ width: 13 }} /> Bank transfer</span>
      </div>
      {(t.active || t.paid) && <button className="hq-btn sm" style={{ justifySelf: "start" }} onClick={() => go("perks")}><Compass /> See and use your {LOOK[planOf(t.plan)].perks.toLowerCase()}</button>}
      <div className="hq-pricing hq-pricing-3" style={{ marginTop: 0 }}>
        {(TIERS as Tier[]).map((tier) => (
          <div key={tier.id} className={"hq-plan" + (tier.featured ? " featured" : "")} style={t.plan === tier.id ? { borderColor: "var(--mint)" } : undefined}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <h3>{tier.name}</h3>
              {t.plan === tier.id ? <span className="hq-chip mint">Your plan</span> : tier.featured ? <span className="hq-chip violet">Most popular</span> : null}
            </div>
            <p style={{ color: "var(--muted)", margin: 0, fontSize: 14 }}>{tier.tagline}</p>
            <div className="price">${tier.price} <small>/ 30 days</small></div>
            <small className="hq-plan-note">{tier.id === "hunter" ? "Includes your 10-day free trial" : "Paid from day one. No free trial."}</small>
            <ul>{tier.benefits.map((b) => <li key={b}><Check />{b}</li>)}</ul>
            <button className={"hq-btn" + (tier.featured ? " primary" : "")} onClick={() => checkout(tier)} disabled={!!busy || !me.features.billing}>
              {busy === tier.id ? <LoaderCircle className="hq-spin" /> : <Landmark />} {busy === tier.id ? "Opening transfer…" : t.plan === tier.id ? "Renew" : `Choose ${tier.name}`}
            </button>
          </div>
        ))}
      </div>
      {payment && <div ref={transferPanel}>
        <BankTransfer key={payment.id} payment={payment} tier={TIERS.find(tier => tier.id === payment.tier)?.name ?? payment.tier}
          submit={async proof => { await api("billing/proof", { body: proof }); await load(); say("Payment screenshot received."); }} />
      </div>}
      {history.length > 0 && (
        <section className="hq-panel">
          <div className="hq-panel-head"><h2>Payment history</h2></div>
          {history.map((p) => (
            <div key={p.id} className="hq-act" style={{ gridTemplateColumns: "1fr auto", cursor: "default" }}>
              <div><b>${p.amount} · {TIERS.find(tier => tier.id === p.tier)?.name ?? p.tier}</b><p>{new Date(p.created).toDateString()} · {p.reference}{p.note ? ` · ${p.note}` : ""}</p>
                {p.method === "grey" && p.status === "pending" && <button className="hq-btn sm" onClick={() => openTransfer(p.id)}>Transfer details</button>}</div>
              <span className={"hq-chip" + (p.status === "confirmed" ? " mint" : p.status === "rejected" ? " coral" : "")}>{p.status === "confirmed" ? "Paid" : p.status}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

type GreyDeposit = { reference: string; sender_name: string | null; amount: string; currency: string; created: number };
type AdminPayment = PaymentRow & { claimed_reference: string | null; user_name: string; user_email: string; decided_by: string | null };
function PaymentsAdmin({ say, refresh }: { say: (m: string) => void; refresh: () => Promise<Me> }) {
  const [rows, setRows] = useState<AdminPayment[] | null>(null);
  const [deposits, setDeposits] = useState<GreyDeposit[]>([]);
  const load = useCallback(() => api<{ payments: AdminPayment[]; deposits: GreyDeposit[] }>("admin/payments")
    .then(r => { setRows(r.payments); setDeposits(r.deposits); }), []);
  useEffect(() => { load().catch((e) => say(e.message)); }, [load, say]);
  async function act(p: AdminPayment, ok: boolean) {
    try {
      if (ok) {
        const reference = p.method === "grey" ? window.prompt("Verify the deposit in Grey and enter its Grey transaction reference.") : "";
        if (reference === null) return;
        await api("admin/payment/confirm", { json: { id: p.id, reference } });
      } else {
        const note = window.prompt("Reason shown to the customer (optional)");
        if (note === null) return;
        await api("admin/payment/reject", { json: { id: p.id, note } });
      }
      say(ok ? `Confirmed. ${p.user_name} is on ${p.tier}.` : "Marked as not received. The customer was told.");
      load(); refresh();
    } catch (e) { say(e instanceof Error ? e.message : "Failed"); }
  }
  if (!rows) return <div className="hq-empty"><LoaderCircle className="hq-spin" /></div>;
  const open = rows.filter((r) => r.status === "pending");
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="hq-note">Matched Grey deposits confirm automatically. For a manual confirmation, check the payer, amount and transaction reference in Grey against the customer’s receipt.</div>
      {deposits.length > 0 && <section className="hq-panel">
        <div className="hq-panel-head"><h2>Unmatched Grey deposits</h2></div>
        {deposits.map(d => <div className="hq-act" key={d.reference}><div><b>{d.currency} {d.amount} · {d.reference}</b>
          <p>{d.sender_name || "Sender unavailable"} · {new Date(d.created).toLocaleDateString()}</p></div></div>)}
      </section>}
      <section className="hq-panel">
        <div className="hq-panel-head"><h2>Waiting for confirmation</h2></div>
        {open.length ? open.map((p) => (
          <div key={p.id} className="hq-act" style={{ gridTemplateColumns: "1fr auto", cursor: "default" }}>
            <div><b>{p.reference} · ${p.amount} · {p.tier}</b><p>{p.user_name} · {p.user_email} · requested {ago(p.created)} ago · {p.method === "grey" ? "Bank transfer" : "Legacy checkout"}</p>
              {p.receipt_mime && <a className="hq-btn sm" href={`/api/hq/admin/payment/receipt?id=${encodeURIComponent(p.id)}`}><Download /> Screenshot</a>}
              {p.claimed_reference && <p>Customer’s Grey reference · {p.claimed_reference}</p>}</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="hq-btn primary sm" onClick={() => act(p, true)}><Check /> Payment received</button>
              <button className="hq-btn ghost sm" onClick={() => act(p, false)}>Not received</button>
            </div>
          </div>
        )) : <div className="hq-empty"><Landmark /><p>No payments waiting.</p></div>}
      </section>
      {rows.length > open.length && (
        <section className="hq-panel">
          <div className="hq-panel-head"><h2>Last 30 days</h2></div>
          {rows.filter((r) => r.status !== "pending").map((p) => (
            <div key={p.id} className="hq-act" style={{ gridTemplateColumns: "1fr auto", cursor: "default" }}>
              <div><b>{p.reference} · ${p.amount} · {p.tier}</b><p>{p.user_name} · {p.status} by {p.decided_by}</p></div>
              <span className={"hq-chip" + (p.status === "confirmed" ? " mint" : " coral")}>{p.status}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/* ── Expert review (human) ─────────────────────────────────────────────── */
type ReviewRow = {
  id: string; status: "submitted" | "in_review" | "delivered" | "cancelled"; target_role: string; notes: string; cv_name: string;
  submitted: number; due: number; started: number | null; delivered: number | null; reviewer: string | null; result_name: string | null; result_docx_name?: string | null; reviewer_note: string;
};
function left(due: number, now: number) {
  const ms = due - now;
  if (ms <= 0) return "due now";
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return h ? `${h}h ${m}m left` : `${m}m left`;
}
const STAGES = [
  { id: "submitted", label: "Received", icon: Check },
  { id: "in_review", label: "3sixty reviewing", icon: UserCheck },
  { id: "delivered", label: "Delivered", icon: Download },
] as const;

/** Reads a file locally, runs the safety checks, and returns it only if it passes. */
async function safeLocalFile(f: File, onlyDocs = false) {
  const local = await checkLocally(f).catch(() => ({ ok: false as const, reason: "That file couldn't be checked safely. Try exporting it to PDF." }));
  if (!local.ok) throw new Error(local.reason);
  if (onlyDocs && local.kind !== "pdf" && local.kind !== "docx") throw new Error("Deliver the finished CV as PDF or DOCX.");
  return f;
}

function ExpertReview({ me, say }: { me: Me; say: (m: string) => void }) {
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [hours, setHours] = useState(24);
  const [role, setRole] = useState(me.profile?.targetTitles[0] ?? "");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const pickRef = useRef<HTMLInputElement>(null);
  const load = useCallback(() => api<{ reviews: ReviewRow[]; hours: number }>("reviews").then((r) => { setRows(r.reviews); setHours(r.hours); }), []);
  useEffect(() => {
    load().catch((e) => say(e.message));
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, [load, say]);
  async function choose(f: File | undefined) {
    if (!f) return;
    try { setFile(await safeLocalFile(f)); say("File checked on your device and ready to send"); }
    catch (e) { say(e instanceof Error ? e.message : "File blocked"); }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("target_role", role);
      fd.append("notes", notes);
      if (file) fd.append("file", file);
      await api("review", { method: "POST", body: fd });
      setFile(null); setNotes("");
      say(`Sent. Your reviewed CV will be back within ${hours} hours.`);
      await load();
    } catch (err) { say(err instanceof Error ? err.message : "Couldn't submit"); } finally { setBusy(false); }
  }
  if (!rows) return <section className="hq-panel hq-empty"><LoaderCircle className="hq-spin" /></section>;
  const open = rows.find((r) => r.status === "submitted" || r.status === "in_review");
  const done = rows.filter((r) => r.status === "delivered");
  return (
    <section className="hq-panel" style={{ borderColor: "rgba(115, 237, 175, 0.3)" }}>
      <div className="hq-panel-head"><UserCheck style={{ width: 18, color: "var(--mint)" }} /><h2>Expert CV review by 3sixty</h2>
        <div className="right"><span className="hq-chip mint"><Clock style={{ width: 12 }} /> back within {hours} hours</span></div></div>
      <div className="hq-panel-body" style={{ display: "grid", gap: 18 }}>
        {open ? (
          <div style={{ display: "grid", gap: 16 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <b style={{ fontSize: 16 }}>{open.status === "submitted" ? "Your CV is in the queue" : "3sixty is working on your CV"}</b>
              <span className={"hq-chip" + (open.due < now ? " coral" : "")}><Clock style={{ width: 12 }} />{left(open.due, now)}</span>
              {open.target_role && <span className="hq-chip">For {open.target_role} roles</span>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
              {STAGES.map((st, i) => {
                const reached = STAGES.findIndex((x) => x.id === open.status) >= i;
                return (
                  <div key={st.id} className="hq-stat" style={{ padding: 14, borderColor: reached ? "rgba(115,237,175,.35)" : undefined }}>
                    <span style={{ color: reached ? "var(--mint)" : undefined }}><st.icon /> Step {i + 1}</span>
                    <b style={{ fontSize: 15, letterSpacing: 0 }}>{st.label}</b>
                    <small>{i === 0 ? ago(open.submitted) + " ago" : i === 1 && open.started ? ago(open.started) + " ago" : "—"}</small>
                  </div>
                );
              })}
            </div>
            {open.status === "submitted" && (
              <button className="hq-btn ghost sm" style={{ justifySelf: "start" }} onClick={async () => {
                await api("review/cancel", { json: { id: open.id } }).then(() => { say("Review cancelled"); load(); }).catch((e) => say(e.message));
              }}>Cancel this review</button>
            )}
          </div>
        ) : (
          <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
            <p style={{ margin: 0, color: "var(--soft)", lineHeight: 1.6 }}>
              3sixty’s CV experts restructure your CV for the roles you want: ATS-safe format, outcome-led bullets, the right keywords. Real people, real judgment, no AI rewrite.
            </p>
            <div className="hq-form-grid">
              <label className="hq-label">Roles you’re targeting<input className="hq-input" value={role} onChange={(e) => setRole(e.target.value)} maxLength={120} placeholder="e.g. Senior Product Designer" /></label>
              <div className="hq-label">CV to review
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className="hq-chip" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><ShieldCheck style={{ width: 13 }} />{file ? file.name : me.profile?.cv_name || "Your uploaded CV"}</span>
                  <button type="button" className="hq-btn sm" onClick={() => pickRef.current?.click()}>{file ? "Change" : "Use another file"}</button>
                  <input ref={pickRef} type="file" accept={ACCEPT} hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
                </div>
              </div>
            </div>
            <label className="hq-label">Anything 3sixty should know? (optional)
              <textarea className="hq-textarea" style={{ minHeight: 90 }} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Career change, a gap to explain, achievements missing from the CV, the companies you're aiming for…" />
            </label>
            <button className="hq-btn primary" style={{ justifySelf: "start" }} disabled={busy || !me.trial.active}>{busy ? <LoaderCircle className="hq-spin" /> : <Send />} Send for expert review</button>
          </form>
        )}
        {done.length > 0 && (
          <div style={{ display: "grid", gap: 10 }}>
            <h4 style={{ margin: 0, font: "500 11.5px var(--mono)", letterSpacing: ".14em", color: "var(--muted)" }}>DELIVERED</h4>
            {done.map((r) => (
              <div key={r.id} className="hq-app-card" style={{ gridTemplateColumns: "1fr auto", alignItems: "center", display: "grid" }}>
                <div style={{ display: "grid", gap: 4 }}>
                  <b>{r.result_name}</b>
                  <span>Delivered {ago(r.delivered ?? 0)} ago{r.target_role ? ` · for ${r.target_role}` : ""}</span>
                  {r.reviewer_note && <span style={{ color: "var(--soft)", whiteSpace: "pre-wrap" }}>“{r.reviewer_note}”</span>}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <a className="hq-btn primary sm" href={`/api/hq/review/file?id=${r.id}&which=result`} download><Download /> {r.result_docx_name ? "PDF" : "Download"}</a>
                  {r.result_docx_name && <a className="hq-btn sm" href={`/api/hq/review/file?id=${r.id}&which=docx`} download><FileText /> Word</a>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ── Review queue (reviewers) ──────────────────────────────────────────── */
type QueueRow = ReviewRow & { user_name: string; user_email: string; headline: string | null; target_titles: string[] | null };
function ReviewQueue({ say, refresh }: { say: (m: string) => void; refresh: () => Promise<Me> }) {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [delivering, setDelivering] = useState<QueueRow | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(() => api<{ reviews: QueueRow[] }>("admin/reviews").then((r) => setRows(r.reviews)), []);
  useEffect(() => {
    load().catch((e) => say(e.message));
    const t = window.setInterval(() => { setNow(Date.now()); load().catch(() => {}); }, 60_000);
    return () => window.clearInterval(t);
  }, [load, say]);
  if (!rows) return <div className="hq-empty"><LoaderCircle className="hq-spin" /></div>;
  const open = rows.filter((r) => r.status !== "delivered"), done = rows.filter((r) => r.status === "delivered");
  const late = open.filter((r) => r.due < now).length;
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="hq-stats">
        <div className="hq-stat"><span><ClipboardCheck /> Waiting</span><b>{open.filter((r) => r.status === "submitted").length}</b><small>not picked up yet</small></div>
        <div className="hq-stat"><span><UserCheck /> In review</span><b>{open.filter((r) => r.status === "in_review").length}</b><small>being worked on</small></div>
        <div className="hq-stat"><span><Clock /> Overdue</span><b style={{ color: late ? "var(--coral)" : undefined }}>{late}</b><small>past the 24-hour promise</small></div>
        <div className="hq-stat"><span><Download /> Delivered</span><b>{done.length}</b><small>last 14 days</small></div>
      </div>
      <section className="hq-panel">
        <div className="hq-panel-head"><h2>Open reviews · soonest due first</h2></div>
        {open.length ? open.map((r) => (
          <div key={r.id} className="hq-act" style={{ gridTemplateColumns: "1fr auto", cursor: "default" }}>
            <div>
              <b>{r.user_name} <span style={{ color: "var(--muted)", fontWeight: 400, fontSize: 13 }}>· {r.user_email}</span></b>
              <p>{r.target_role ? `Target: ${r.target_role}` : "No target given"}{r.headline ? ` · Now: ${r.headline}` : ""}</p>
              {r.notes && <p style={{ color: "var(--soft)", whiteSpace: "pre-wrap" }}>“{r.notes}”</p>}
              <div className="hq-reasons" style={{ marginTop: 8 }}>
                <span className={"hq-chip" + (r.due < now ? " coral" : " mint")}><Clock style={{ width: 12 }} />{r.due < now ? "OVERDUE" : left(r.due, now)}</span>
                <span className="hq-chip">{r.status === "in_review" ? `In review · ${r.reviewer}` : "Waiting"}</span>
                <span className="hq-chip">Received {ago(r.submitted)} ago</span>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <a className="hq-btn sm" href={`/api/hq/review/file?id=${r.id}&which=cv`} download><Download /> {r.cv_name.length > 24 ? "CV" : r.cv_name}</a>
              {r.status === "submitted" && <button className="hq-btn sm" onClick={async () => { await api("admin/review/claim", { json: { id: r.id } }).then(() => { say("It's yours. The candidate has been told."); load(); refresh(); }).catch((e) => say(e.message)); }}><UserCheck /> Start review</button>}
              <a className="hq-btn primary sm" href={`/admin/studio/${r.id}`}><FileText /> Open in CV Studio</a>
              <button className="hq-btn sm" onClick={() => setDelivering(r)}><Send /> Upload file</button>
            </div>
          </div>
        )) : <div className="hq-empty"><ClipboardCheck /><p>Queue is clear. New submissions appear here (and in your email when email is set up).</p></div>}
      </section>
      {done.length > 0 && (
        <section className="hq-panel">
          <div className="hq-panel-head"><h2>Recently delivered</h2></div>
          {done.map((r) => (
            <div key={r.id} className="hq-act" style={{ gridTemplateColumns: "1fr auto", cursor: "default" }}>
              <div><b>{r.user_name}</b><p>{r.result_name} · by {r.reviewer} · {r.delivered && r.delivered > r.due ? "late" : "on time"}</p></div>
              <a className="hq-btn ghost sm" href={`/api/hq/review/file?id=${r.id}&which=result`} download><Download /></a>
            </div>
          ))}
        </section>
      )}
      {delivering && <DeliverDrawer now={now} r={delivering} close={() => setDelivering(null)} done={() => { setDelivering(null); load(); refresh(); }} say={say} />}
    </div>
  );
}
function DeliverDrawer({ r, now, close, done, say }: { r: QueueRow; now: number; close: () => void; done: () => void; say: (m: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("id", r.id); fd.append("note", note); fd.append("file", file);
      const out = await api<{ late: boolean }>("admin/review/deliver", { method: "POST", body: fd });
      say(out.late ? "Delivered (after the 24-hour mark). The candidate has been notified." : "Delivered on time. The candidate has been notified.");
      done();
    } catch (e) { say(e instanceof Error ? e.message : "Couldn't deliver"); setBusy(false); }
  }
  return (
    <>
      <div className="hq-drawer-veil" onClick={close} />
      <aside className="hq-drawer" role="dialog" aria-modal="true">
        <div className="hq-drawer-head"><button className="hq-icon-btn hq-close" onClick={close} aria-label="Close"><X /></button>
          <span className="hq-kicker">Deliver review</span><h2>{r.user_name}</h2><div style={{ color: "var(--muted)" }}>{r.target_role || "No target role given"} · {left(r.due, now)}</div></div>
        <div className="hq-drawer-body">
          <label className="hq-label">Finished CV (PDF or DOCX, checked on this device first)
            <input className="hq-input" type="file" accept=".pdf,.docx" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = "";
              if (!f) return;
              try { setFile(await safeLocalFile(f, true)); } catch (err) { setFile(null); say(err instanceof Error ? err.message : "File blocked"); }
            }} />
          </label>
          {file && <div className="hq-note"><ShieldCheck style={{ width: 15, verticalAlign: -3 }} /> {file.name} passed the safety check.</div>}
          <label className="hq-label">Note to the candidate (optional)
            <textarea className="hq-textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="What you changed and why, and how to tailor it for each application…" />
          </label>
          <button className="hq-btn primary" disabled={!file || busy} onClick={send}>{busy ? <LoaderCircle className="hq-spin" /> : <Send />} Deliver to candidate</button>
        </div>
      </aside>
    </>
  );
}
