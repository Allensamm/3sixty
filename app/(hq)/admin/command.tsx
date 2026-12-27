"use client";
// The admin home screen, payments and problems tabs, and the ⌘K search.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle, Bot, Check, CheckCircle2, CircleAlert, ClipboardCheck, CreditCard, Download, LoaderCircle, LogIn, Mail, RefreshCw, Search, Send, Sparkles, UserPlus, X,
} from "lucide-react";
import { ago, api, fmt, mailto, money, TIER_LABEL } from "./api";

type Go = (tab: string) => void;
type Attention = {
  id: string; level: "critical" | "warning" | "chance"; title: string; detail: string; at: number;
  user?: string; tab?: string; mail?: { to: string; subject: string; body: string };
};
type Bucket = { from: number; to: number; signups: number; active: number; revenue: number };
type Command = {
  now: number; days: number; planValue: number; problems: number; reviews: number;
  totals: Record<"customers" | "signups" | "signups_before" | "online" | "active_1d" | "active_7d" | "paying" | "trials" | "revenue" | "revenue_before" | "revenue_all", number>;
  funnel: Record<"signed_up" | "cv" | "matched" | "applied" | "checkout" | "paid", number>;
  series: Bucket[];
  feed: { k: string; user_id: string; at: number; t: string; name: string }[];
  attention: Attention[];
  health: { name: string; ok: boolean; at: number | null; note: string }[];
};

/** Load now, then keep fresh while the tab is visible. Keeps the last good data if a refresh fails. */
function useLive<T>(path: string, every: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(path);
  const load = useCallback(async () => {
    latest.current = path;
    setBusy(true);
    try {
      const d = await api<T>(path);
      if (latest.current === path) { setData(d); setError(""); }
    } catch (e) { if (latest.current === path) setError(e instanceof Error ? e.message : "Couldn't load"); }
    finally { if (latest.current === path) setBusy(false); }
  }, [path]);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (!document.hidden) void load(); }, every);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load, every]);
  return { data, error, busy, load };
}
const Loading = ({ error, retry }: { error: string; retry: () => void }) => error
  ? <div className="ad-loading" role="alert">{error} <button className="hq-btn sm" onClick={retry}>Try again</button></div>
  : <div className="ad-loading"><LoaderCircle className="hq-spin" /> Loading…</div>;
const Stale = ({ error }: { error: string }) => error ? <div className="hq-note" role="alert">Couldn’t refresh, so this may be out of date: {error}</div> : null;

const LEVEL = {
  critical: { label: "Fix now", icon: CircleAlert },
  warning: { label: "Check", icon: AlertTriangle },
  chance: { label: "Reach out", icon: Sparkles },
} as const;

export function CommandTab({ openUser, go }: { openUser: (id: string) => void; go: Go }) {
  const [days, setDays] = useState(30);
  const [all, setAll] = useState(false);
  const { data: d, error, busy, load } = useLive<Command>(`admin/crm/command?days=${days}`, 20_000);
  if (!d) return <Loading error={error} retry={load} />;
  const t = d.totals;
  const urgent = d.attention.filter((a) => a.level !== "chance").length;
  const shown = all ? d.attention : d.attention.slice(0, 6);
  return (
    <>
      <header className="ad-head">
        <div>
          <h1>{urgent ? `${urgent} thing${urgent === 1 ? " needs" : "s need"} you` : "All clear"}</h1>
          <p><i className={"ad-live" + (error ? " off" : "")} />{error ? "Not updating" : "Live"} · {fmt(t.online)} online now · your own admin accounts aren’t counted</p>
        </div>
        <div className="ad-head-tools">
          <div className="ad-seg" role="group" aria-label="Period">{[7, 30, 90].map((n) => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}</div>
          <button className="hq-icon-btn" onClick={load} disabled={busy} aria-label="Refresh" title="Refresh">{busy ? <LoaderCircle className="hq-spin" /> : <RefreshCw />}</button>
        </div>
      </header>
      <Stale error={error} />

      <section className="ad-tiles" aria-label="Key numbers">
        <Tile label="Revenue" value={money(t.revenue)} change={[t.revenue, t.revenue_before]} days={d.days} note={`${money(t.revenue_all)} all time`} />
        <Tile label="Paying customers" value={fmt(t.paying)} note={`${money(d.planValue)} per 30 days if all renew`} />
        <Tile label="New sign-ups" value={fmt(t.signups)} change={[t.signups, t.signups_before]} days={d.days} note={`${fmt(t.customers)} customers in total`} />
        <Tile label="Active this week" value={fmt(t.active_7d)} note={`${fmt(t.active_1d)} today · ${fmt(t.trials)} on trial`} />
      </section>

      <div className="ad-cols">
        <section className="ad-card" aria-labelledby="needs">
          <div className="ad-card-head"><h2 id="needs">Needs you</h2><small className="ad-muted">Most urgent first</small></div>
          {shown.map((a) => {
            const L = LEVEL[a.level];
            return (
              <article key={a.id} className={"ad-need " + a.level}>
                <L.icon aria-hidden />
                <div><span className="ad-level">{L.label}{a.at > 0 && a.at < d.now - 60_000 ? ` · ${ago(a.at)} ago` : ""}</span><b>{a.title}</b><p>{a.detail}</p></div>
                <div className="ad-need-actions">
                  {a.mail && <a className="hq-btn sm" href={mailto(a.mail)} title={`Draft an email to ${a.mail.to}`}><Mail /> Email</a>}
                  {a.user ? <button className="hq-btn ghost sm" onClick={() => openUser(a.user!)}>Open</button> : a.tab ? <button className="hq-btn sm" onClick={() => go(a.tab!)}>Open</button> : null}
                </div>
              </article>
            );
          })}
          {!d.attention.length && <p className="ad-empty"><CheckCircle2 /> Nothing is waiting on you.</p>}
          {d.attention.length > 6 && <button className="hq-btn ghost sm" style={{ justifySelf: "start" }} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${d.attention.length}`}</button>}
        </section>
        <div className="ad-stack">
        <Funnel f={d.funnel} days={d.days} />
        <section className="ad-card">
          <div className="ad-card-head"><h2>Systems</h2></div>
          {d.health.map((h) => (
            <div key={h.name} className="ad-line">
              <span className={"ad-state " + (h.ok ? "ok" : "bad")}>{h.ok ? <Check aria-hidden /> : <CircleAlert aria-hidden />}{h.ok ? "OK" : "Problem"}</span>
              <span><b>{h.name}</b><small>{h.note}</small></span>
              {h.at ? <time>{ago(h.at)} ago</time> : null}
            </div>
          ))}
        </section>
        </div>
      </div>

      <div className="ad-trends">
        <Columns title="Revenue" rows={d.series} pick="revenue" format={money} />
        <Columns title="Sign-ups" rows={d.series} pick="signups" format={fmt} />
        <Columns title="Customers signing in" rows={d.series} pick="active" format={fmt} />
      </div>

      <Feed rows={d.feed} openUser={openUser} />
    </>
  );
}

function Tile({ label, value, note, change, days }: { label: string; value: string; note: string; change?: [number, number]; days?: number }) {
  let delta = "";
  if (change) {
    const [now, was] = change;
    // Percentages on tiny numbers mislead, so small counts show the plain difference.
    delta = now === was ? "No change" : was >= 20 ? `${now > was ? "Up" : "Down"} ${Math.round((Math.abs(now - was) / was) * 100)}%` : `${now > was ? "Up" : "Down"} from ${label === "Revenue" ? money(was) : fmt(was)}`;
  }
  return (
    <div className="ad-tile"><span>{label}</span><b>{value}</b>
      {change && <em className={change[0] > change[1] ? "up" : change[0] < change[1] ? "down" : ""}>{delta} <small>vs previous {days} days</small></em>}
      <small>{note}</small></div>
  );
}

const STEPS = [["signed_up", "Signed up"], ["cv", "Uploaded a CV"], ["matched", "Got matches"], ["applied", "Applied to a role"], ["checkout", "Opened checkout"], ["paid", "Paid"]] as const;
function Funnel({ f, days }: { f: Command["funnel"]; days: number }) {
  const total = f.signed_up;
  // The step that loses the most people is the one worth fixing first.
  const drops = STEPS.map(([k], i) => (i ? Math.max(0, f[STEPS[i - 1][0]] - f[k]) : 0));
  const worst = Math.max(...drops);
  const at = drops.indexOf(worst);
  return (
    <section className="ad-card">
      <div className="ad-card-head"><h2>Where customers drop off</h2><small className="ad-muted">Joined in the last {days} days</small></div>
      {total ? <>
        <ol className="ad-funnel">
          {STEPS.map(([k, label]) => (
            <li key={k}>
              <span>{label}</span><b>{fmt(f[k])} <small>{Math.round((f[k] / total) * 100)}%</small></b>
              <i><u style={{ width: `${(f[k] / total) * 100}%` }} /></i>
            </li>
          ))}
        </ol>
        {worst > 0 && <p className="ad-insight"><b>Biggest loss:</b> {fmt(worst)} {worst === 1 ? "person" : "people"} between “{STEPS[at - 1][1]}” and “{STEPS[at][1]}”.</p>}
      </> : <p className="ad-empty">Nobody has joined in this period.</p>}
    </section>
  );
}

const date = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const span = (r: Bucket) => (r.to - r.from < 86_400_000 ? date(r.from) : `${date(r.from)} – ${date(r.to)}`);
function Columns({ title, rows, pick, format }: { title: string; rows: Bucket[]; pick: "signups" | "active" | "revenue"; format: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...rows.map((r) => r[pick]));
  const h = hover === null ? null : rows[hover];
  return (
    <section className="ad-card">
      <div className="ad-card-head"><h2>{title}</h2><small className="ad-muted" aria-live="polite">{h ? <><b>{format(h[pick])}</b> · {span(h)}</> : max ? `Peak ${format(max)}` : ""}</small></div>
      {max ? <div className="ad-plot" onMouseLeave={() => setHover(null)} aria-hidden>
        {rows.map((r, i) => <span key={r.from} className={hover === i ? "on" : ""} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}><i style={{ height: r[pick] ? `max(3px, ${(r[pick] / max) * 100}%)` : 0 }} /></span>)}
      </div> : <div className="ad-plot none">None in this period</div>}
      <div className="ad-axis" aria-hidden><span>{date(rows[0].from)}</span><span>Today</span></div>
      <details className="ad-data"><summary>View as table</summary><table><thead><tr><th>Date (UTC)</th><th>{title}</th></tr></thead>
        <tbody>{[...rows].reverse().map((r) => <tr key={r.from}><td>{span(r)}</td><td>{format(r[pick])}</td></tr>)}</tbody></table></details>
    </section>
  );
}

const EVENT: Record<string, [typeof Mail, string]> = {
  signup: [UserPlus, "signed up"], login: [LogIn, "signed in"], paid: [CreditCard, "paid"], checkout: [CreditCard, "opened checkout for"],
  applied: [Send, "applied to"], autopilot: [Bot, "had autopilot apply to"], review: [ClipboardCheck, "asked for a review"],
};
function Feed({ rows, openUser }: { rows: Command["feed"]; openUser: (id: string) => void }) {
  const [logins, setLogins] = useState(false);
  const show = rows.filter((r) => logins || r.k !== "login").slice(0, 12);
  return (
    <section className="ad-card">
      <div className="ad-card-head"><h2>Latest activity</h2><div className="ad-seg sm" role="group" aria-label="Filter activity">
        <button aria-pressed={!logins} onClick={() => setLogins(false)}>Key events</button><button aria-pressed={logins} onClick={() => setLogins(true)}>With sign-ins</button></div></div>
      {show.length ? show.map((r, i) => {
        const [Icon, verb] = EVENT[r.k] ?? [Check, r.k];
        return (
          <button key={r.k + r.at + i} className={"ad-event " + r.k} onClick={() => openUser(r.user_id)}>
            <Icon aria-hidden /><span><b>{r.name}</b> {verb} {r.k === "review" && r.t ? `for ${r.t}` : r.t}</span><time>{ago(r.at)}</time>
          </button>
        );
      }) : <p className="ad-empty">No activity yet.</p>}
    </section>
  );
}

// ── Payments ───────────────────────────────────────────────────────────────
type Payment = {
  id: string; user_id: string; tier: string; amount: number; reference: string; status: string; created: number; decided: number | null; decided_by: string | null;
  note: string; method: string; receipt_mime: string | null; name: string; email: string;
};
type Deposit = { reference: string; sender_name: string | null; amount: string; currency: string; created: number };
const METHOD: Record<string, string> = { bachs: "Card", grey: "Bank transfer", flutterwave: "Flutterwave" };
const PAY_VIEWS: [string, string, (p: Payment) => boolean][] = [
  ["all", "All", () => true], ["paid", "Paid", (p) => p.status === "confirmed"],
  ["unpaid", "Checkout not finished", (p) => p.status === "pending" && p.method === "bachs"],
  ["transfer", "Transfers waiting", (p) => p.status === "pending" && p.method === "grey"], ["rejected", "Rejected", (p) => p.status === "rejected"],
];
export function PaymentsTab({ openUser }: { openUser: (id: string) => void }) {
  const { data, error, load } = useLive<{ payments: Payment[]; deposits: Deposit[] }>("admin/crm/payments", 30_000);
  const [view, setView] = useState("all");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  async function run(p: Payment, job: () => Promise<string>) {
    setBusy(p.id); setMsg("");
    try { setMsg(await job()); await load(); } catch (e) { setMsg(e instanceof Error ? e.message : "That didn't work"); } finally { setBusy(""); }
  }
  const check = (p: Payment) => run(p, async () => {
    const { result } = await api<{ result: string }>("admin/crm/check-payment", { json: { id: p.id } });
    return result === "confirmed" ? `Bachs confirms ${p.name} paid. Their plan is on.` : result === "processing" ? `Bachs says ${p.name} hasn't completed payment.` : `Bachs says ${p.name}'s checkout expired or wasn't paid in full.`;
  });
  const confirmIt = (p: Payment) => {
    const reference = p.method === "grey" ? window.prompt(`Find ${p.name}'s $${p.amount} deposit in Grey and enter its transaction reference.`) : window.confirm(`Mark ${p.name}'s $${p.amount} as paid?`) ? "" : null;
    if (reference !== null) void run(p, async () => { await api("admin/payment/confirm", { json: { id: p.id, reference } }); return `${p.name}'s plan is on.`; });
  };
  const reject = (p: Payment) => {
    const note = window.prompt(`Tell ${p.name} their payment wasn't received? Add a reason (optional).`);
    if (note !== null) void run(p, async () => { await api("admin/payment/reject", { json: { id: p.id, note } }); return `${p.name} was told.`; });
  };
  if (!data) return <Loading error={error} retry={load} />;
  const rows = data.payments.filter(PAY_VIEWS.find((v) => v[0] === view)![2]);
  return (
    <>
      <header className="ad-head"><div><h1>Payments</h1><p>Card payments confirm themselves. The latest 200 are shown here.</p></div></header>
      <Stale error={error} />
      <div className="ad-filters">{PAY_VIEWS.map(([id, l, f]) => <button key={id} className={view === id ? "on" : ""} aria-pressed={view === id} onClick={() => setView(id)}>{l} {data.payments.filter(f).length}</button>)}</div>
      {msg && <div className="hq-note" role="status">{msg}</div>}
      {data.deposits.length > 0 && <section className="ad-card"><div className="ad-card-head"><h2>Deposits with no matching order</h2></div>
        {data.deposits.map((x) => <div key={x.reference} className="ad-line"><span>{x.currency} {x.amount}</span><span>{x.sender_name || "Unknown sender"} · {x.reference}</span><time>{ago(x.created)} ago</time></div>)}</section>}
      <section className="ad-card ad-table-wrap"><table className="ad-table">
        <thead><tr><th>Customer</th><th>Plan</th><th>Amount</th><th>Method</th><th>Status</th><th>When</th><th>Reference</th><th><span className="ad-sr">Actions</span></th></tr></thead>
        <tbody>{rows.length ? rows.map((p) => (
          <tr key={p.id}>
            <td><button className="ad-link" onClick={() => openUser(p.user_id)}><b>{p.name}</b><small>{p.email}</small></button></td>
            <td>{TIER_LABEL[p.tier] ?? p.tier}</td><td className="num">{money(p.amount)}</td><td>{METHOD[p.method] ?? p.method}</td>
            <td><span className={"hq-chip " + (p.status === "confirmed" ? "mint" : p.status === "rejected" ? "coral" : "")}>{p.status === "confirmed" ? "Paid" : p.status === "rejected" ? "Rejected" : p.method === "bachs" ? "Not finished" : "Waiting"}</span></td>
            <td title={new Date(p.created).toLocaleString()}>{ago(p.decided ?? p.created)} ago</td><td><code>{p.reference}</code></td>
            <td><div className="ad-need-actions">
              {p.receipt_mime && <a className="hq-btn ghost sm" href={`/api/hq/admin/payment/receipt?id=${encodeURIComponent(p.id)}`}><Download /> Receipt</a>}
              {p.status === "pending" && (p.method === "bachs" ? <button className="hq-btn sm" disabled={busy === p.id} onClick={() => check(p)}>Check with Bachs</button>
                : <><button className="hq-btn sm" disabled={busy === p.id} onClick={() => confirmIt(p)}>Received</button><button className="hq-btn ghost sm" disabled={busy === p.id} onClick={() => reject(p)}>Not received</button></>)}
            </div></td>
          </tr>
        )) : <tr><td colSpan={8} className="ad-empty">Nothing here.</td></tr>}</tbody>
      </table></section>
    </>
  );
}

// ── Problems ───────────────────────────────────────────────────────────────
export type Problem = { area: string; message: string; detail: string; user_id: string | null; name: string | null; email: string | null; n: number; first: number; last: number };
const AREA: Record<string, string> = { payment: "Payment", matching: "Job matching", app: "App error" };
export function ProblemRow({ p, openUser, done }: { p: Problem; openUser?: (id: string) => void; done: () => void }) {
  const [state, setState] = useState("");
  async function fix() {
    setState("busy");
    try { await api("admin/crm/resolve", { json: { detail: p.detail, user: p.user_id } }); done(); } catch (e) { setState(e instanceof Error ? e.message : "Failed"); }
  }
  return (
    <article className={"ad-need " + (p.area === "payment" ? "critical" : "warning")}>
      <CircleAlert aria-hidden />
      <div><span className="ad-level">{AREA[p.area] ?? p.area} · {p.n > 1 ? `${fmt(p.n)} times, last ` : ""}{ago(p.last)} ago</span><b>{p.name ?? "Not tied to one customer"}</b><p>{p.message}</p>{state && state !== "busy" && <p role="alert">{state}</p>}</div>
      <div className="ad-need-actions">
        {p.email && <a className="hq-btn sm" href={mailto({ to: p.email, subject: "A problem you may have hit on 3sixty", body: `Hi ${(p.name ?? "").split(" ")[0] || "there"},\n\nWe noticed something went wrong while you were using 3sixty. I'm sorry about that. ` })}><Mail /> Email</a>}
        {p.user_id && openUser && <button className="hq-btn ghost sm" onClick={() => openUser(p.user_id!)}>Open</button>}
        <button className="hq-btn sm" onClick={fix} disabled={state === "busy"}><Check /> Fixed</button>
      </div>
    </article>
  );
}
export function ProblemsTab({ openUser }: { openUser: (id: string) => void }) {
  const { data, error, load } = useLive<{ problems: Problem[] }>("admin/crm/problems", 30_000);
  if (!data) return <Loading error={error} retry={load} />;
  return (
    <>
      <header className="ad-head"><div><h1>Problems</h1><p>Errors customers hit in the last 30 days. If one happens again after you mark it fixed, it comes back.</p></div></header>
      <Stale error={error} />
      <section className="ad-card">{data.problems.length ? data.problems.map((p) => <ProblemRow key={p.detail + p.user_id} p={p} openUser={openUser} done={load} />)
        : <p className="ad-empty"><CheckCircle2 /> No open problems.</p>}</section>
    </>
  );
}

// ── ⌘K ─────────────────────────────────────────────────────────────────────
export function Palette({ tabs, go, openUser, close }: { tabs: { id: string; label: string }[]; go: Go; openUser: (id: string) => void; close: () => void }) {
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string; email: string }[]>([]);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const back = document.activeElement as HTMLElement | null; input.current?.focus(); return () => back?.focus?.(); }, []);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => api<{ users: typeof people }>(`admin/crm/users?q=${encodeURIComponent(q.trim())}&filter=all&page=0`)
      .then((r) => { if (live) setPeople(r.users.slice(0, 7)); }).catch(() => {}), 150);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const items = [
    ...tabs.filter((t) => t.label.toLowerCase().includes(q.trim().toLowerCase())).map((t) => ({ key: "t" + t.id, title: t.label, sub: "Go to", run: () => go(t.id) })),
    ...people.map((p) => ({ key: p.id, title: p.name, sub: p.email, run: () => openUser(p.id) })),
  ];
  const on = Math.min(at, items.length - 1);
  return (
    <>
      <div className="hq-drawer-veil" onClick={close} />
      <div className="ad-palette" role="dialog" aria-modal="true" aria-label="Search">
        <label><Search aria-hidden /><input ref={input} value={q} placeholder="Find a customer or go to a page" role="combobox" aria-expanded aria-controls="ad-results" aria-activedescendant={items[on] ? "ad-r" + on : undefined}
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(items.length - 1, on + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, on - 1)); }
            if (e.key === "Enter" && items[on]) { close(); items[on].run(); }
            if (e.key === "Escape") close();
            if (e.key === "Tab") e.preventDefault();
          }} /><button className="hq-icon-btn" onClick={close} aria-label="Close"><X /></button></label>
        <ul id="ad-results" role="listbox">{items.map((x, i) => (
          <li key={x.key} id={"ad-r" + i} role="option" aria-selected={i === on} onMouseEnter={() => setAt(i)} onClick={() => { close(); x.run(); }}><b>{x.title}</b><small>{x.sub}</small></li>
        ))}{!items.length && <li className="ad-empty">No matches.</li>}</ul>
      </div>
    </>
  );
}

/** Quick help for one customer, from their drawer. */
export function CustomerActions({ user, now, changed }: { now: number; user: { id: string; name: string; email: string; plan_until: number; trial_ends: number }; changed: () => void }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(ask: string, path: string, json: unknown, done: string) {
    if (!window.confirm(ask)) return;
    setBusy(true);
    try { await api(path, { json }); setMsg(done); changed(); } catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }
  const what = user.plan_until > now ? "plan" : "free trial";
  const give = (days: number) => run(`Give ${user.name} ${days} more days of ${what}? They'll be notified in the app.`, "admin/crm/extend", { id: user.id, days }, `Added ${days} days to their ${what}.`);
  return (
    <div className="ad-actions">
      <a className="hq-btn sm" href={mailto({ to: user.email, subject: "Your 3sixty account", body: `Hi ${user.name.split(" ")[0]},\n\n` })}><Mail /> Email</a>
      <button className="hq-btn sm" disabled={busy} onClick={() => give(3)}>+3 days</button>
      <button className="hq-btn sm" disabled={busy} onClick={() => give(30)}>+30 days</button>
      <button className="hq-btn ghost sm" disabled={busy} onClick={() => run(`Sign ${user.name} out on every device?`, "admin/crm/signout", { id: user.id }, "Signed out everywhere.")}>Sign out everywhere</button>
      {msg && <span role="status">{msg}</span>}
    </div>
  );
}
