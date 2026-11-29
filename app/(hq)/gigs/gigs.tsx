"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import {
  ArrowLeft, ArrowUpRight, BadgeDollarSign, Check, Clock, ExternalLink, FileText, LoaderCircle, RefreshCw, Search, ShieldCheck, Sparkles, Upload, X, Zap,
} from "lucide-react";
import { OrbitMark, Wordmark } from "../brand";
import { checkLocally } from "../jobs/cv-local";

type CvBrief = { name: string | null; updated: number | null; headline?: string; titles: string[]; skills: string[] } | null;
type Me = { user: { name: string; email: string }; mode: "jobs" | "own"; jobsCv: CvBrief; gigCv: CvBrief; saved_query: string; jobsAccess: boolean };
type Gig = { id: string; source: string; title: string; text: string; url: string; posted: number; budget: string; who: string; tags: string[]; score: number };
type Result = { gigs: Gig[]; sources: { name: string; ok: boolean; count: number; ms: number }[]; hours: number; terms: string[]; related?: string[]; took: number; cached: boolean; elsewhere: { name: string; url: string }[] };

const SUGGEST = ["Logo design", "WordPress", "Shopify", "React", "Video editing", "Copywriting", "Data entry", "Virtual assistant", "Translation", "UI/UX design", "Python script", "SEO"];
const HOURS = [1, 3, 6, 12];

async function api<T>(path: string, init?: { json?: unknown; body?: FormData }): Promise<T> {
  const r = await fetch("/api/hq/" + path, {
    method: init ? "POST" : "GET",
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: "no-store",
  });
  const out = (await r.json().catch(() => ({}))) as { error?: string };
  if (r.status === 401) location.href = "/login?next=/gigs";
  if (!r.ok) throw new Error(out.error || "Something went wrong");
  return out as T;
}
const age = (t: number, now: number) => {
  const m = Math.max(0, Math.round((now - t) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`;
};

/** Full-screen "you're entering another space" transition, played on the way in and out. */
function Gate({ dir, onDone }: { dir: "in" | "out"; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { const t = setTimeout(onDone, dir === "in" ? 500 : 150); return () => clearTimeout(t); }
    const tl = gsap.timeline({ onComplete: onDone });
    if (dir === "in") {
      tl.fromTo(el.querySelector(".gd-gate-ring"), { scale: 0.2, opacity: 0, rotate: -120 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.7, ease: "expo.out" })
        .fromTo(el.querySelectorAll(".gd-gate-line"), { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.09, ease: "power3.out" }, "-=0.35")
        .to(el.querySelector(".gd-gate-ring"), { scale: 9, opacity: 0, duration: 0.75, ease: "power3.in" }, "+=0.55")
        .to(el, { opacity: 0, duration: 0.35 }, "-=0.25");
    } else {
      tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.25 })
        .fromTo(el.querySelectorAll(".gd-gate-line"), { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, stagger: 0.06 }, "-=0.05")
        .to({}, { duration: 0.25 });
    }
    return () => { tl.kill(); };
  }, [dir, onDone]);
  return (
    <div ref={root} className={"gd-gate " + dir} aria-live="polite">
      <div className="gd-gate-ring"><OrbitMark size={120} spinning /></div>
      {dir === "in" ? (
        <>
          <span className="gd-gate-line gd-kick">Now entering</span>
          <h1 className="gd-gate-line">The Gig Desk</h1>
          <p className="gd-gate-line">Freelance work posted in the last 12 hours. Free for every 3sixty member.</p>
        </>
      ) : (
        <>
          <span className="gd-gate-line gd-kick">Heading back</span>
          <h1 className="gd-gate-line">To your job search</h1>
        </>
      )}
    </div>
  );
}

export default function GigDesk() {
  const [gate, setGate] = useState<"in" | "out" | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [q, setQ] = useState("");
  const [hours, setHours] = useState(12);
  const [useCv, setUseCv] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [source, setSource] = useState("All");
  const [sort, setSort] = useState<"match" | "new">("match");
  const [live, setLive] = useState(true);
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());
  const [cvOpen, setCvOpen] = useState(false);
  const [uploading, setUploading] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  // Play the entrance once per visit (not on every reload within the session).
  useEffect(() => {
    if (!sessionStorage.getItem("gd-entered")) { sessionStorage.setItem("gd-entered", "1"); setGate("in"); }
    api<Me>("gigs/me").then((m) => { setMe(m); setQ(m.saved_query); setUseCv(!m.saved_query && !!(m.mode === "own" ? m.gigCv : m.jobsCv)); }).catch((e) => setErr(e.message));
  }, []);
  const leave = () => { sessionStorage.removeItem("gd-entered"); setGate("out"); };
  const gateDone = useCallback(() => { setGate((g) => { if (g === "out") location.href = "/jobs"; return null; }); }, []);

  const run = useCallback(async (opts?: { quiet?: boolean; q?: string }) => {
    const query = opts?.q ?? q;
    if (!query.trim() && !useCv) { setErr("Type what you're looking for, or turn on “Match my CV”."); return; }
    if (!opts?.quiet) { setBusy(true); setErr(""); }
    try {
      const r = await api<Result>("gigs/search", { json: { q: query, cv: useCv, hours } });
      setRes((old) => {
        if (old && opts?.quiet) setSeenIds(new Set(old.gigs.map((g) => g.id)));
        else setSeenIds(new Set());
        return r;
      });
      setNow(Date.now());
    } catch (e) { if (!opts?.quiet) setErr(e instanceof Error ? e.message : "Search failed"); }
    finally { if (!opts?.quiet) setBusy(false); }
  }, [q, useCv, hours]);

  // Live mode: re-run the search every 5 minutes and mark what's new.
  useEffect(() => {
    if (!live || !res) return;
    const t = setInterval(() => void run({ quiet: true }), 5 * 60_000);
    return () => clearInterval(t);
  }, [live, res, run]);

  async function upload(f: File) {
    setUploading("Checking the file on your device…");
    const local = await checkLocally(f).catch(() => ({ ok: false as const, reason: "That file couldn't be checked safely. Try exporting it to PDF." }));
    if (!local.ok) { setUploading(""); setErr(local.reason); return; }
    setUploading("Reading your CV…");
    const fd = new FormData();
    fd.append("file", f);
    if (local.text) fd.append("clientText", local.text.slice(0, 100_000));
    try {
      const r = await api<{ titles: string[]; skills: string[] }>("gigs/cv", { body: fd });
      setMe((m) => m && { ...m, mode: "own", gigCv: { name: f.name, updated: Date.now(), titles: r.titles, skills: r.skills } });
      setUseCv(true); setCvOpen(false);
    } catch (e) { setErr(e instanceof Error ? e.message : "Upload failed"); } finally { setUploading(""); }
  }
  async function pickMode(mode: "jobs" | "own") {
    if (mode === "own" && !me?.gigCv) { fileRef.current?.click(); return; }
    await api("gigs/mode", { json: { mode } }).catch(() => {});
    setMe((m) => m && { ...m, mode });
    setUseCv(true); setCvOpen(false);
  }

  const cv = me ? (me.mode === "own" ? me.gigCv : me.jobsCv) : null;
  const list = useMemo(() => {
    const all = res?.gigs ?? [];
    const f = source === "All" ? all : all.filter((g) => g.source === source);
    return sort === "new" ? [...f].sort((a, b) => b.posted - a.posted) : f;
  }, [res, source, sort]);
  const fresh = res?.gigs.filter((g) => now - g.posted < 3600_000).length ?? 0;

  return (
    <div className="gd">
      {gate && <Gate dir={gate} onDone={gateDone} />}
      <header className="gd-top">
        <button className="gd-back" onClick={leave} title="Back to your job search"><ArrowLeft /> Jobs</button>
        <a href="/gigs" className="gd-brand"><Wordmark size={18} /><span className="gd-badge">Gig Desk</span></a>
        <nav className="gd-switch" aria-label="Switch space">
          <button onClick={leave}>Job search</button>
          <span className="on">Gig Desk</span>
        </nav>
        <span className="gd-free"><Sparkles /> Free for every member</span>
      </header>

      <section className="gd-hero">
        <span className="gd-kick">For freelancers · the last {hours} hour{hours === 1 ? "" : "s"} only</span>
        <h1>Find paid gigs <em>before the crowd does.</em></h1>
        <p>Type exactly what you do, or match your CV. Fresh freelance, contract and part-time work, posted minutes ago, ranked for you.</p>

        <form className="gd-search" onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. logo design, Shopify store, “React contract”" aria-label="What gigs are you looking for?" />
          <button className="hq-btn go" disabled={busy}>{busy ? <LoaderCircle className="hq-spin" /> : <Zap />} Find gigs</button>
        </form>

        <div className="gd-controls">
          <div className="gd-seg" role="group" aria-label="Posted within">
            <Clock />{HOURS.map((h) => <button key={h} className={hours === h ? "on" : ""} onClick={() => setHours(h)}>{h}h</button>)}
          </div>
          <button className={"gd-cvtoggle" + (useCv ? " on" : "")} onClick={() => (cv ? setUseCv(!useCv) : setCvOpen(true))}>
            <span className="gd-check">{useCv && <Check />}</span>
            Match my CV{cv ? <small>{me?.mode === "own" ? "Gigs CV" : "Jobs CV"}: {cv.titles.slice(0, 2).join(", ") || cv.name}</small> : <small>add one</small>}
          </button>
          <button className="gd-link" onClick={() => setCvOpen(true)}><FileText /> Choose CV</button>
        </div>
        <div className="gd-suggest">{SUGGEST.map((s) => <button key={s} onClick={() => { setQ(s); void run({ q: s }); }}>{s}</button>)}</div>
        {err && <div className="gd-err">{err}</div>}
      </section>

      {res && (
        <section className="gd-results">
          <div className="gd-results-head">
            <div>
              <h2>{list.length} gig{list.length === 1 ? "" : "s"} <span>in the last {res.hours}h</span></h2>
              <p>{fresh ? <><i className="gd-dot" /> {fresh} posted in the last hour · </> : null}searched {res.terms.slice(0, 6).join(", ")}{res.terms.length > 6 ? "…" : ""} in {(res.took / 1000).toFixed(1)}s</p>
              {res.related?.length ? <p className="gd-related">Also searched related work: {res.related.join(" · ")}</p> : null}
            </div>
            <div className="gd-results-actions">
              <label className="gd-live"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Live (refresh every 5 min)</label>
              <div className="gd-seg sm">{(["match", "new"] as const).map((s) => <button key={s} className={sort === s ? "on" : ""} onClick={() => setSort(s)}>{s === "match" ? "Best match" : "Newest"}</button>)}</div>
              <button className="hq-icon-btn" onClick={() => run()} title="Refresh now"><RefreshCw /></button>
            </div>
          </div>
          <div className="gd-sources">
            {["All", ...res.sources.filter((s) => s.count).map((s) => s.name)].map((n) => (
              <button key={n} className={source === n ? "on" : ""} onClick={() => setSource(n)}>{n}{n !== "All" && <b>{res.sources.find((s) => s.name === n)?.count}</b>}</button>
            ))}
          </div>
          {list.length ? (
            <div className="gd-list">
              {list.map((g) => (
                <article key={g.id} className={"gd-card" + (seenIds.size && !seenIds.has(g.id) ? " is-new" : "")}>
                  <div className="gd-card-top">
                    <span className={"gd-src s-" + g.source.replace(/\W/g, "").toLowerCase()}>{g.source}</span>
                    <span className={"gd-age" + (now - g.posted < 3600_000 ? " hot" : "")}><Clock />{age(g.posted, now)}</span>
                    {seenIds.size > 0 && !seenIds.has(g.id) && <span className="gd-newtag">New</span>}
                    <span className="gd-match" title="How well it fits your search">{g.score}%</span>
                  </div>
                  <h3><a href={g.url} target="_blank" rel="noreferrer noopener">{g.title}</a></h3>
                  {g.text && <p>{g.text}</p>}
                  <div className="gd-card-foot">
                    {g.budget && <span className="gd-budget"><BadgeDollarSign />{g.budget}</span>}
                    {g.who && <span className="gd-who">{g.who}</span>}
                    {g.tags.slice(0, 4).map((t) => <span key={t} className="gd-tag">{t}</span>)}
                    <a className="hq-btn sm gd-open" href={g.url} target="_blank" rel="noreferrer noopener">Open gig <ArrowUpRight /></a>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="gd-empty"><Search /><p>Nothing in the last {res.hours} hours for that yet. Try a broader term, a longer window, or switch on Live: new gigs land all day.</p></div>
          )}
          <aside className="gd-elsewhere">
            <div><b>Also search where you’re signed in</b><p>These networks don’t allow automated searching, so we open the right search for you, in your own account, sorted newest first.</p></div>
            <div className="gd-elsewhere-links">{res.elsewhere.map((l) => <a key={l.name} href={l.url} target="_blank" rel="noreferrer noopener">{l.name}<ExternalLink /></a>)}</div>
          </aside>
        </section>
      )}

      {!res && !busy && (
        <section className="gd-how">
          {[[Search, "Say what you do", "A skill, a tool, a deliverable. Use commas for several, quotes for exact phrases."], [Clock, "Only fresh work", "Everything was posted in the last 12 hours, so you can be one of the first to reply."], [ShieldCheck, "Straight to the source", "Every gig opens on the site it was posted. 3sixty never sits between you and the client."]].map(([I, t, d]) => {
            const Icon = I as typeof Search;
            return <div key={t as string}><Icon /><b>{t as string}</b><p>{d as string}</p></div>;
          })}
        </section>
      )}

      {cvOpen && me && (
        <>
          <div className="hq-drawer-veil" onClick={() => setCvOpen(false)} />
          <aside className="gd-modal" role="dialog" aria-modal="true">
            <button className="hq-icon-btn gd-close" onClick={() => setCvOpen(false)} aria-label="Close"><X /></button>
            <h2>Which CV should match your gigs?</h2>
            <p>Your freelance offer can differ from the job you’re hunting. Use the same CV, or a separate one just for gigs.</p>
            <button className={"gd-choice" + (me.mode === "jobs" ? " on" : "")} onClick={() => (me.jobsCv ? pickMode("jobs") : (location.href = "/jobs?view=profile"))}>
              <FileText /><div><b>Same CV as my job search</b><small>{me.jobsCv ? `${me.jobsCv.name} · ${me.jobsCv.titles.slice(0, 2).join(", ")}` : "No CV in Jobs yet: add one there"}</small></div>{me.mode === "jobs" && me.jobsCv && <Check />}
            </button>
            <button className={"gd-choice" + (me.mode === "own" ? " on" : "")} onClick={() => pickMode("own")}>
              <Upload /><div><b>A separate CV for gigs</b><small>{me.gigCv ? `${me.gigCv.name} · ${me.gigCv.titles.slice(0, 2).join(", ")}` : "Upload a freelance CV or portfolio summary"}</small></div>{me.mode === "own" && me.gigCv && <Check />}
            </button>
            {me.gigCv && <button className="gd-link" onClick={() => fileRef.current?.click()}><Upload /> Replace gigs CV</button>}
            {uploading && <div className="gd-uploading"><LoaderCircle className="hq-spin" /> {uploading}</div>}
            <p className="gd-fine"><ShieldCheck /> Files are checked for hidden scripts on your device before upload. Your gigs CV is never sent to employers.</p>
          </aside>
        </>
      )}
      <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.doc,.txt,.rtf,.odt,.md" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
    </div>
  );
}
