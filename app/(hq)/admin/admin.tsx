"use client";
import { useCallback, useEffect, useState } from "react";
import {
  Activity, ArrowRight, BarChart3, BriefcaseBusiness, ClipboardCheck, Clock, CreditCard, Download, FileText, LoaderCircle, LogIn,
  Monitor, RefreshCw, Search, ShieldCheck, Smartphone, UserPlus, Users, X,
} from "lucide-react";
import { Wordmark } from "../brand";
import { ago, api, device, fmt, money, until } from "./api";

type Me = { name: string; email: string; admin: boolean };
type Tab = "overview" | "users" | "logins" | "reviews" | "security";
type Overview = {
  counts: Record<string, number>;
  mrr: number;
  tiers: { plan_tier: string; n: number }[];
  series: { day: number; signups: number; active: number }[];
};
type UserRow = {
  id: string; name: string; email: string; created: number; last_seen: number; last_login: number; logins: number; plan_tier: string | null;
  plan_until: number; trial_ends: number; cv_name: string | null; headline: string | null; location: string | null; matches: number;
  applications: number; reviews_open: number; paid_total: number;
};
type Login = { at: number; kind: string; ip: string; ua: string; user_id: string; name: string; email: string; plan_tier: string | null; plan_until: number };
type QueueRow = {
  id: string; kind?: "cv" | "tailor" | "linkedin" | "call" | "prep"; link?: string | null; role_title?: string | null; role_company?: string | null; role_url?: string | null; plan_tier?: string | null; status: string; target_role: string; notes: string; cv_name: string; submitted: number; due: number; started: number | null; delivered: number | null;
  reviewer: string | null; user_name: string; user_email: string; headline: string | null;
};
type Detail = {
  user: UserRow & { plan: string; autopilot: boolean };
  profile: { doc: { headline?: string; summary?: string; skills?: string[]; targetTitles?: string[]; years?: number; seniority?: string; location?: string }; cv_name: string; updated: number } | null;
  counts: Record<string, number>;
  logins: { at: number; kind: string; ip: string; ua: string }[];
  activity: { kind: string; title: string; body: string; created: number }[];
  payments: { tier: string; amount: number; reference: string; status: string; created: number; note: string }[];
  reviews: { id: string; status: string; target_role: string; submitted: number; due: number; delivered: number | null; reviewer: string | null }[];
};

const planOf = (u: { plan_tier: string | null; plan_until: number; trial_ends?: number }, now: number) =>
  u.plan_until > now ? { label: (u.plan_tier ?? "paid")[0].toUpperCase() + (u.plan_tier ?? "paid").slice(1), cls: "mint" }
    : (u.trial_ends ?? 0) > now ? { label: "Trial", cls: "violet" } : { label: "Expired", cls: "" };
const online = (t: number, now: number) => now - t < 5 * 60_000;

export default function AdminApp({ me, initialTab }: { me: Me; initialTab?: string }) {
  const tabs: { id: Tab; label: string; icon: typeof Users }[] = me.admin
    ? [{ id: "overview", label: "Overview", icon: BarChart3 }, { id: "users", label: "Users", icon: Users }, { id: "logins", label: "Sign-ins", icon: LogIn }, { id: "reviews", label: "CV reviews", icon: ClipboardCheck }, { id: "security", label: "Security", icon: ShieldCheck }]
    : [{ id: "reviews", label: "CV reviews", icon: ClipboardCheck }];
  const [tab, setTab] = useState<Tab>(tabs.some((t) => t.id === initialTab) ? (initialTab as Tab) : tabs[0].id);
  const [openUser, setOpenUser] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const go = (t: Tab) => { setTab(t); history.replaceState(null, "", `/admin?tab=${t}`); };

  return (
    <div className="ad-shell">
      <aside className="ad-side">
        <a href="/admin" className="ad-brand"><Wordmark size={19} /><span className="ad-badge">Admin</span></a>
        <nav>
          {tabs.map((t) => <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => go(t.id)}><t.icon />{t.label}</button>)}
          {me.admin && <a href="/jobs?view=payments"><CreditCard />Payments</a>}
          {me.admin && <a href="/desk"><BriefcaseBusiness />Lead desk</a>}
          <a href="/gigs"><BriefcaseBusiness />Gig Desk</a>
          <a href="/jobs"><ArrowRight />Job seeker app</a>
        </nav>
        <div className="ad-me"><b>{me.name}</b><span>{me.email}</span><span className="hq-chip mint" style={{ justifySelf: "start" }}><ShieldCheck style={{ width: 12 }} />{me.admin ? "Admin" : "Reviewer"}</span></div>
      </aside>
      <main className="ad-main">
        {tab === "overview" && <OverviewTab openUser={setOpenUser} go={go} />}
        {tab === "users" && <UsersTab now={now} openUser={setOpenUser} />}
        {tab === "logins" && <LoginsTab now={now} openUser={setOpenUser} />}
        {tab === "reviews" && <ReviewsTab now={now} />}
        {tab === "security" && <SecurityTab now={now} />}
      </main>
      {openUser && <UserDrawer id={openUser} now={now} close={() => setOpenUser(null)} />}
    </div>
  );
}

function Head({ title, sub, onRefresh, busy }: { title: string; sub: string; onRefresh?: () => void; busy?: boolean }) {
  return (
    <div className="ad-head">
      <div><h1>{title}</h1><p>{sub}</p></div>
      {onRefresh && <button className="hq-btn sm" onClick={onRefresh} disabled={busy}>{busy ? <LoaderCircle className="hq-spin" /> : <RefreshCw />} Refresh</button>}
    </div>
  );
}

function OverviewTab({ openUser, go }: { openUser: (id: string) => void; go: (t: Tab) => void }) {
  const [d, setD] = useState<Overview | null>(null);
  const [logins, setLogins] = useState<Login[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [o, l] = await Promise.all([api<Overview>("admin/crm/overview"), api<{ logins: Login[] }>("admin/crm/logins")]);
      setD(o); setLogins(l.logins.slice(0, 8));
    } finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <div className="ad-loading"><LoaderCircle className="hq-spin" /> Loading overview…</div>;
  const c = d.counts;
  const max = Math.max(1, ...d.series.map((s) => Math.max(s.signups, s.active)));
  const kpis: [string, string, string, typeof Users][] = [
    ["Users", fmt(c.users), `+${fmt(c.new_7d)} this week · +${fmt(c.new_24h)} today`, Users],
    ["Active (24h)", fmt(c.active_24h), `${fmt(c.active_7d)} this week · ${fmt(c.logins_24h)} sign-ins today`, Activity],
    ["Paying", fmt(c.paid), `${fmt(c.trials)} on trial`, CreditCard],
    ["Monthly revenue", money(d.mrr), `${money(c.revenue_30d)} collected in 30 days`, BarChart3],
    ["Open CV reviews", fmt(c.reviews_open), c.reviews_overdue ? `${fmt(c.reviews_overdue)} overdue` : "none overdue", ClipboardCheck],
    ["With a CV", fmt(c.with_cv), `${fmt(c.matches)} roles matched · ${fmt(c.applications)} applications`, FileText],
  ];
  return (
    <>
      <Head title="Overview" sub="Live across all 3sixty accounts." onRefresh={load} busy={busy} />
      <div className="ad-kpis">
        {kpis.map(([l, v, s, I]) => (
          <div key={l} className={"ad-kpi" + (l === "Open CV reviews" && c.reviews_overdue ? " alert" : "")} onClick={l === "Open CV reviews" ? () => go("reviews") : undefined}>
            <span><I />{l}</span><b>{v}</b><small>{s}</small>
          </div>
        ))}
      </div>
      <div className="ad-grid2">
        <section className="ad-card">
          <div className="ad-card-head"><h2>Last 14 days</h2><span className="ad-legend"><i className="a" />Sign-ups <i className="b" />Active users</span></div>
          <div className="ad-chart">
            {d.series.map((s) => (
              <div key={s.day} className="ad-bar" title={`${new Date(s.day).toDateString()}: ${s.signups} sign-ups, ${s.active} active`}>
                <div className="stack"><i className="b" style={{ height: `${(s.active / max) * 100}%` }} /><i className="a" style={{ height: `${(s.signups / max) * 100}%` }} /></div>
                <span>{new Date(s.day).getUTCDate()}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="ad-card">
          <div className="ad-card-head"><h2>Latest sign-ins</h2><button className="hq-btn ghost sm" onClick={() => go("logins")}>All <ArrowRight /></button></div>
          {logins.length ? logins.map((l, i) => (
            <button key={i} className="ad-row-btn" onClick={() => openUser(l.user_id)}>
              <span className="ad-avatar">{l.name[0]}</span>
              <div><b>{l.name}</b><small>{l.kind === "signup" ? "Signed up" : "Signed in"} · {device(l.ua)}</small></div>
              <time>{ago(l.at)} ago</time>
            </button>
          )) : <p className="ad-empty">No sign-ins recorded yet. They appear here from now on.</p>}
          <small className="ad-foot">Plans: {d.tiers.length ? d.tiers.map((t) => `${t.plan_tier} ${t.n}`).join(" · ") : "no paid plans yet"}</small>
        </section>
      </div>
    </>
  );
}

function UsersTab({ now, openUser }: { now: number; openUser: (id: string) => void }) {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      api<{ users: UserRow[] }>(`admin/crm/users?q=${encodeURIComponent(q)}&filter=${filter}&page=${page}`).then((r) => setRows(r.users)).catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, filter, page]);
  const filters: [string, string][] = [["all", "All"], ["active", "Active today"], ["paid", "Paying"], ["trial", "On trial"], ["expired", "Expired"], ["nocv", "No CV yet"], ["reviews", "Review open"]];
  return (
    <>
      <Head title="Users" sub="Everyone with a 3sixty account, most recently active first." />
      <div className="ad-toolbar">
        <label className="ad-search"><Search /><input placeholder="Search name, email or headline" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></label>
        <div className="ad-filters">{filters.map(([id, l]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => { setFilter(id); setPage(0); }}>{l}</button>)}</div>
      </div>
      <section className="ad-card ad-table-wrap">
        <table className="ad-table">
          <thead><tr><th>User</th><th>Plan</th><th>Last seen</th><th>Sign-ins</th><th>CV</th><th>Matches</th><th>Applied</th><th>Paid</th><th>Joined</th></tr></thead>
          <tbody>
            {rows === null ? <tr><td colSpan={9} className="ad-empty"><LoaderCircle className="hq-spin" /></td></tr>
              : rows.length ? rows.map((u) => {
                const p = planOf(u, now);
                return (
                  <tr key={u.id} onClick={() => openUser(u.id)}>
                    <td><div className="ad-user"><span className="ad-avatar">{u.name[0]}{online(u.last_seen, now) && <i className="ad-online" />}</span><div><b>{u.name}</b><small>{u.email}</small></div></div></td>
                    <td><span className={"hq-chip " + p.cls}>{p.label}</span></td>
                    <td>{u.last_seen ? (online(u.last_seen, now) ? <span style={{ color: "var(--mint)" }}>Online now</span> : `${ago(u.last_seen)} ago`) : "—"}</td>
                    <td>{fmt(u.logins)}</td>
                    <td>{u.cv_name ? <span title={u.cv_name}>{u.headline || "Uploaded"}</span> : <span className="ad-muted">None</span>}{u.reviews_open > 0 && <span className="hq-chip gold" style={{ marginLeft: 6 }}>Review</span>}</td>
                    <td>{fmt(u.matches)}</td>
                    <td>{fmt(u.applications)}</td>
                    <td>{u.paid_total ? money(u.paid_total) : "—"}</td>
                    <td>{new Date(u.created).toLocaleDateString()}</td>
                  </tr>
                );
              }) : <tr><td colSpan={9} className="ad-empty">No users match.</td></tr>}
          </tbody>
        </table>
      </section>
      <div className="ad-pager">
        <button className="hq-btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page + 1}</span>
        <button className="hq-btn sm" disabled={(rows?.length ?? 0) < 50} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </>
  );
}

function LoginsTab({ now, openUser }: { now: number; openUser: (id: string) => void }) {
  const [rows, setRows] = useState<Login[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { setRows((await api<{ logins: Login[] }>("admin/crm/logins")).logins); } finally { setBusy(false); } }, []);
  useEffect(() => { void load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  return (
    <>
      <Head title="Sign-ins" sub="Every sign-up and sign-in, newest first. Refreshes every minute." onRefresh={load} busy={busy} />
      <section className="ad-card">
        {rows === null ? <div className="ad-loading"><LoaderCircle className="hq-spin" /></div> : rows.length ? rows.map((l, i) => {
          const p = planOf(l, now);
          return (
            <button key={i} className="ad-row-btn ad-login" onClick={() => openUser(l.user_id)}>
              <span className={"ad-kind " + l.kind}>{l.kind === "signup" ? <UserPlus /> : <LogIn />}</span>
              <div><b>{l.name} <span className={"hq-chip " + p.cls}>{p.label}</span></b><small>{l.email}</small></div>
              <div className="ad-dev">{/iPhone|Android/.test(l.ua) ? <Smartphone /> : <Monitor />}<span>{device(l.ua)}</span><small>{l.ip || "IP hidden"}</small></div>
              <time title={new Date(l.at).toLocaleString()}>{ago(l.at)} ago</time>
            </button>
          );
        }) : <p className="ad-empty">No sign-ins recorded yet. Sign-ins are logged from today onward.</p>}
      </section>
    </>
  );
}

type SecData = {
  lockdown: { on: boolean; reason: string }; envLock: boolean; sessions: number;
  events: { at: number; ip: string; kind: string; detail: string; user_id: string | null }[];
  top: { ip: string; n: number; last: number }[];
  banned: { ip: string; until: number; reason: string; at: number }[];
};
const EVENT_LABEL: Record<string, string> = { forbidden: "Admin access refused", bad_origin: "Cross-site request blocked", rate_limited: "Rate limit hit", bad_webhook: "Forged payment webhook", bad_cron: "Scheduled job without secret", too_large: "Oversized request", banned_hit: "Banned address", lockdown: "Lockdown changed", admin_action: "Admin action" };

function SecurityTab({ now }: { now: number }) {
  const [d, setD] = useState<SecData | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => setD(await api<SecData>("admin/security")), []);
  useEffect(() => { void load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  async function act(path: string, body: unknown, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(path);
    try { const r = await api<Record<string, unknown>>(path, { json: body }); setMsg(path.endsWith("signout-all") ? `Signed out ${r.signedOut} sessions.` : "Done."); await load(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); } finally { setBusy(""); }
  }
  if (!d) return <div className="ad-loading"><LoaderCircle className="hq-spin" /> Loading security…</div>;
  const recent = d.events.filter((e) => now - e.at < 86_400_000 && e.kind !== "admin_action").length;
  return (
    <>
      <Head title="Security" sub="Automatic defences, live. Suspicious addresses are banned for 24 hours after 25 incidents in 10 minutes." onRefresh={load} busy={!!busy} />
      <div className="ad-kpis">
        <div className={"ad-kpi" + (d.lockdown.on ? " alert" : "")}><span><ShieldCheck />Status</span><b>{d.lockdown.on ? "LOCKED DOWN" : "Normal"}</b><small>{d.lockdown.on ? d.lockdown.reason || "Paused by an admin" : "All services running"}</small></div>
        <div className="ad-kpi"><span><Activity />Incidents (24h)</span><b>{fmt(recent)}</b><small>{d.top.length} addresses involved</small></div>
        <div className="ad-kpi"><span><X />Banned addresses</span><b>{fmt(d.banned.length)}</b><small>{fmt(d.sessions)} active sessions</small></div>
      </div>
      <section className="ad-card">
        <div className="ad-card-head"><h2>Emergency controls</h2></div>
        <p className="ad-muted" style={{ margin: 0, fontSize: 14 }}>Lockdown pauses everything customers can do (searches, sweeps, uploads, payments, scheduled jobs and every outside API call) and shows a maintenance message. Nothing is deleted, and you can still sign in here to lift it. For a total cut-off even if the database is compromised, set <code>LOCKDOWN=1</code> in Vercel and redeploy.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {d.envLock ? <span className="hq-chip coral">Locked by the LOCKDOWN environment variable</span>
            : d.lockdown.on ? <button className="hq-btn go" disabled={!!busy} onClick={() => act("admin/security/lockdown", { on: false })}>Lift lockdown</button>
              : <button className="hq-btn" style={{ borderColor: "var(--coral)", color: "var(--coral)" }} disabled={!!busy} onClick={() => { const reason = prompt("Reason for lockdown (shown to admins only)") ?? ""; void act("admin/security/lockdown", { on: true, reason }, "Pause 3sixty for every customer now?"); }}>Lock down 3sixty</button>}
          <button className="hq-btn" disabled={!!busy} onClick={() => act("admin/security/signout-all", {}, "Sign out every user except you? Use this if you suspect stolen sessions.")}>Sign everyone out</button>
        </div>
        {msg && <p className="ad-muted" style={{ margin: "8px 0 0" }}>{msg}</p>}
      </section>
      <div className="ad-grid2">
        <section className="ad-card">
          <div className="ad-card-head"><h2>Most active suspicious addresses (24h)</h2></div>
          {d.top.length ? d.top.map((t) => (
            <div key={t.ip} className="ad-line"><code>{t.ip || "unknown"}</code><span>{t.n} incidents · last {ago(t.last)} ago</span>
              {d.banned.some((b) => b.ip === t.ip) ? <span className="hq-chip coral">banned</span> : <button className="hq-btn ghost sm" onClick={() => act("admin/security/ban", { ip: t.ip }, `Ban ${t.ip} for 7 days?`)}>Ban</button>}</div>
          )) : <p className="ad-empty">No suspicious activity in the last 24 hours.</p>}
        </section>
        <section className="ad-card">
          <div className="ad-card-head"><h2>Banned addresses</h2></div>
          {d.banned.length ? d.banned.map((b) => (
            <div key={b.ip} className="ad-line"><code>{b.ip}</code><span>{b.reason} · until {new Date(b.until).toLocaleString()}</span><button className="hq-btn ghost sm" onClick={() => act("admin/security/unban", { ip: b.ip })}>Unban</button></div>
          )) : <p className="ad-empty">No addresses are banned.</p>}
        </section>
      </div>
      <section className="ad-card">
        <div className="ad-card-head"><h2>Security events</h2></div>
        {d.events.length ? d.events.map((e, i) => (
          <div key={i} className="ad-line"><span className={"hq-chip " + (e.kind === "admin_action" || e.kind === "lockdown" ? "" : "coral")}>{EVENT_LABEL[e.kind] ?? e.kind}</span><span>{e.detail} · <code>{e.ip || "?"}</code></span><time>{ago(e.at)} ago</time></div>
        )) : <p className="ad-empty">No events yet.</p>}
      </section>
    </>
  );
}

const KIND_LABEL = { cv: "CV review", tailor: "Tailor for a job", linkedin: "LinkedIn review", call: "1:1 career call", prep: "Interview prep" } as const;
const TIER_LABEL: Record<string, string> = { hunter: "Launch", headhunter: "Orbit", executive: "Full 360" };

function NoteDrawer({ r, close, done }: { r: QueueRow; close: () => void; done: () => void }) {
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const kind = r.kind ?? "cv";
  const hint = kind === "call" ? "Confirm the date, time (with time zone) and the call link, e.g. Tue 3 Dec, 6:00pm WAT · meet.google.com/abc-defg-hij. Add a short agenda."
    : kind === "linkedin" ? "Headline, About, Experience and Skills: what to change and the suggested wording. Attach a document if you rewrote it."
      : "For this interview: the company and role, likely questions with strong answers from their CV, questions to ask, salary range and red flags.";
  async function send() {
    setBusy(true); setErr("");
    try {
      const fd = new FormData(); fd.append("id", r.id); fd.append("note", note); if (file) fd.append("file", file);
      const res = await fetch("/api/hq/admin/review/note", { method: "POST", body: fd });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(out.error || "Couldn't deliver");
      done();
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't deliver"); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="hq-drawer-veil" onClick={close} />
      <aside className="hq-drawer" role="dialog" aria-modal="true">
        <div className="hq-drawer-head"><button className="hq-icon-btn hq-close" onClick={close} aria-label="Close"><X /></button>
          <span className="hq-kicker">{KIND_LABEL[kind]}</span><h2>{r.user_name}</h2><p style={{ margin: 0, color: "var(--muted)" }}>{r.user_email}{r.target_role ? ` · ${r.target_role}` : ""}</p></div>
        <div className="hq-drawer-body">
          {r.link && <a className="hq-btn ghost sm" href={r.link} target="_blank" rel="noreferrer noopener">Open their LinkedIn profile</a>}
          {r.notes && <div className="hq-note">“{r.notes}”</div>}
          {r.cv_name && <a className="hq-btn ghost sm" href={`/api/hq/review/file?id=${r.id}&which=cv`} download><Download /> Their CV</a>}
          <label className="hq-label">Message to the customer<textarea className="hq-input" rows={12} value={note} onChange={(e) => setNote(e.target.value)} placeholder={hint} /></label>
          <label className="hq-label">Attachment (optional, PDF or Word)<input type="file" accept=".pdf,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          {err && <div className="hq-note" style={{ borderColor: "rgba(255,143,107,.4)" }}>{err}</div>}
          <button className="hq-btn go" onClick={send} disabled={busy || note.trim().length < 20}>{busy ? <LoaderCircle className="hq-spin" /> : null} Deliver to customer</button>
        </div>
      </aside>
    </>
  );
}

function ReviewsTab({ now }: { now: number }) {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [noting, setNoting] = useState<QueueRow | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { setRows((await api<{ reviews: QueueRow[] }>("admin/reviews")).reviews); } finally { setBusy(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const open = (rows ?? []).filter((r) => r.status !== "delivered"), done = (rows ?? []).filter((r) => r.status === "delivered");
  return (
    <>
      <Head title="CV reviews" sub="Open a review in CV Studio, rebuild the CV, and deliver PDF + Word straight to the candidate." onRefresh={load} busy={busy} />
      <section className="ad-card">
        <div className="ad-card-head"><h2>Queue · {open.length}</h2></div>
        {rows === null ? <div className="ad-loading"><LoaderCircle className="hq-spin" /></div> : open.length ? open.map((r) => {
          const left = r.due - now;
          return (
            <div key={r.id} className="ad-review">
              <span className={"ad-due " + (left < 0 ? "late" : left < 3 * 3600_000 ? "soon" : "")}><Clock />{left < 0 ? `${until(-left)} overdue` : `${until(left)} left`}</span>
              <div>
                <b>{r.user_name} <span className="hq-chip violet">{KIND_LABEL[r.kind ?? "cv"]}</span> <span className={"hq-chip " + (r.status === "in_review" ? "gold" : "")}>{r.status === "in_review" ? `In review · ${r.reviewer}` : "New"}</span>{r.plan_tier && <span className="hq-chip mint">{TIER_LABEL[r.plan_tier] ?? r.plan_tier}</span>}</b>
                <small>{r.kind === "tailor" && r.role_title ? <>For <a href={r.role_url ?? "#"} target="_blank" rel="noreferrer noopener">{r.role_title} at {r.role_company}</a></> : r.target_role ? `For ${r.target_role}` : r.headline || r.user_email} · received {ago(r.submitted)} ago</small>
                {r.notes && <p>“{r.notes}”</p>}
              </div>
              <div className="ad-review-actions">
                {r.cv_name && <a className="hq-btn ghost sm" href={`/api/hq/review/file?id=${r.id}&which=cv`} download title="Original CV"><Download /></a>}
                {(r.kind ?? "cv") === "cv" || r.kind === "tailor"
                  ? <a className="hq-btn go sm" href={`/admin/studio/${r.id}`}><FileText /> Open in CV Studio</a>
                  : <button className="hq-btn go sm" onClick={() => setNoting(r)}><FileText /> Deliver notes</button>}
              </div>
            </div>
          );
        }) : <p className="ad-empty">The queue is clear. New submissions land here.</p>}
      </section>
      {done.length > 0 && (
        <section className="ad-card">
          <div className="ad-card-head"><h2>Delivered (14 days)</h2></div>
          {done.map((r) => (
            <div key={r.id} className="ad-review done">
              <span className="ad-due ok"><ShieldCheck />{r.delivered && r.delivered > r.due ? "Late" : "On time"}</span>
              <div><b>{r.user_name}</b><small>by {r.reviewer} · {ago(r.delivered ?? 0)} ago{r.target_role ? ` · ${r.target_role}` : ""}</small></div>
              <div className="ad-review-actions">
                <a className="hq-btn ghost sm" href={`/admin/studio/${r.id}`}>View</a>
                <a className="hq-btn ghost sm" href={`/api/hq/review/file?id=${r.id}&which=result`} download><Download /></a>
              </div>
            </div>
          ))}
        </section>
      )}
      {noting && <NoteDrawer r={noting} close={() => setNoting(null)} done={() => { setNoting(null); void load(); }} />}
    </>
  );
}

function UserDrawer({ id, now, close }: { id: string; now: number; close: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api<Detail>(`admin/crm/user?id=${encodeURIComponent(id)}`).then(setD).catch((e) => setErr(e.message)); }, [id]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && close(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [close]);
  return (
    <>
      <div className="hq-drawer-veil" onClick={close} />
      <aside className="hq-drawer ad-drawer" role="dialog" aria-modal="true">
        <div className="hq-drawer-head"><button className="hq-icon-btn hq-close" onClick={close} aria-label="Close"><X /></button>
          {d ? <><span className="hq-kicker">{planOf(d.user, now).label} · joined {new Date(d.user.created).toLocaleDateString()}</span><h2>{d.user.name}</h2><p style={{ margin: 0, color: "var(--muted)" }}>{d.user.email}</p></> : <h2>{err || "Loading…"}</h2>}
        </div>
        {d && (
          <div className="hq-drawer-body">
            <div className="ad-mini">
              <div><span>Last seen</span><b>{d.user.last_seen ? (online(d.user.last_seen, now) ? "Online now" : `${ago(d.user.last_seen)} ago`) : "—"}</b></div>
              <div><span>Sign-ins</span><b>{fmt(d.user.logins)}</b></div>
              <div><span>Matches</span><b>{fmt(d.counts.matches)}</b></div>
              <div><span>Applied</span><b>{fmt(d.counts.applications)}</b></div>
              <div><span>Interviews</span><b>{fmt(d.counts.interviews)}</b></div>
              <div><span>Plan ends</span><b>{d.user.plan_until > now ? new Date(d.user.plan_until).toLocaleDateString() : d.user.trial_ends > now ? `Trial · ${until(d.user.trial_ends - now)}` : "—"}</b></div>
            </div>
            {d.profile && (
              <section className="ad-sec"><h3>CV & profile</h3>
                <p><b>{d.profile.doc.headline || "No headline"}</b> · {d.profile.doc.seniority ?? "?"}, {d.profile.doc.years ?? "?"} yrs · {d.profile.doc.location || "location unknown"}</p>
                {d.profile.doc.summary && <p className="ad-muted">{d.profile.doc.summary.slice(0, 400)}</p>}
                <p className="ad-muted">Targets: {(d.profile.doc.targetTitles ?? []).join(", ") || "none"}</p>
                <p className="ad-muted">{d.profile.cv_name} · updated {ago(d.profile.updated)} ago</p>
              </section>
            )}
            {d.reviews.length > 0 && (
              <section className="ad-sec"><h3>CV reviews</h3>
                {d.reviews.map((r) => (
                  <div key={r.id} className="ad-line"><span className={"hq-chip " + (r.status === "delivered" ? "mint" : r.status === "cancelled" ? "" : "gold")}>{r.status.replace("_", " ")}</span>
                    <span>{r.target_role || "No target"} · {new Date(r.submitted).toLocaleDateString()}</span>
                    <a className="hq-btn ghost sm" href={`/admin/studio/${r.id}`}>Studio</a></div>
                ))}
              </section>
            )}
            <section className="ad-sec"><h3>Sign-in history</h3>
              {d.logins.length ? d.logins.map((l, i) => (
                <div key={i} className="ad-line"><span className={"ad-kind sm " + l.kind}>{l.kind === "signup" ? <UserPlus /> : <LogIn />}</span><span>{device(l.ua)} · {l.ip || "—"}</span><time>{new Date(l.at).toLocaleString()}</time></div>
              )) : <p className="ad-muted">No sign-ins recorded since tracking started.</p>}
            </section>
            {d.payments.length > 0 && (
              <section className="ad-sec"><h3>Payments</h3>
                {d.payments.map((p, i) => <div key={i} className="ad-line"><span className={"hq-chip " + (p.status === "confirmed" ? "mint" : p.status === "rejected" ? "coral" : "")}>{p.status}</span><span>${p.amount} · {p.tier} · {p.reference}</span><time>{new Date(p.created).toLocaleDateString()}</time></div>)}
              </section>
            )}
            <section className="ad-sec"><h3>Activity</h3>
              {d.activity.length ? d.activity.map((a, i) => <div key={i} className="ad-line"><span><b>{a.title}</b>{a.body ? ` · ${a.body.slice(0, 90)}` : ""}</span><time>{ago(a.created)} ago</time></div>) : <p className="ad-muted">No activity yet.</p>}
            </section>
          </div>
        )}
      </aside>
    </>
  );
}
