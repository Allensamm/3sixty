"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDownWideNarrow,
  Bookmark,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Database,
  ExternalLink,
  MessageCircle,
  Mail,
  Phone,
  Globe2,
  History,
  LayoutDashboard,
  LoaderCircle,
  MapPin,
  Menu,
  Radio,
  Radar,
  ScanLine,
  Search,
  SlidersHorizontal,
  SquareStack,
  Terminal,
  Waves,
  X,
  Zap,
  RotateCcw,
  Code2,
} from "lucide-react";
import Startups from "./startups";
import LeadScout from "./lead-scout";
import type { Job } from "@/lib/scout/model";
import type { Dashboard, Run, JobVisit } from "@/lib/scout/types";

type View =
  | "overview"
  | "opportunities"
  | "saved"
  | "job-history"
  | "startups"
  | "leads"
  | "sources"
  | "history";
const nav = [
  { id: "overview", text: "Overview", icon: LayoutDashboard },
  { id: "opportunities", text: "Opportunity feed", icon: Radio },
  { id: "startups", text: "Startup search", icon: BriefcaseBusiness },
  { id: "leads", text: "Lead scout", icon: Radar },
  { id: "saved", text: "Saved opportunities", icon: Bookmark },
  { id: "job-history", text: "Job history", icon: History },
  { id: "sources", text: "Source directory", icon: Database },
  { id: "history", text: "Scan history", icon: History },
] as const;
const topics = [
  "Squarespace",
  "Web design",
  "AI websites",
  "Website help",
  "Redesign",
  "Webflow",
  "WordPress",
  "Shopify",
  "Wix",
  "Framer",
  "Web development",
  "Landing pages",
  "E-commerce",
  "UX/UI design",
  "Websites",
  "Digital design",
];
const regions = [
  ["US", "United States"],
  ["UK", "United Kingdom"],
  ["DE", "Germany"],
  ["EU", "Europe"],
  ["Global", "Worldwide"],
];
const fmt = (n: number | undefined) =>
  n == null ? "—" : n.toLocaleString("en-US");
const time = (n: number) =>
  new Date(n).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }) + " UTC";
function ago(n: number, now: number) {
  if (!n) return "Date unavailable";
  const m = Math.max(0, Math.floor((now - n) / 60000));
  return m < 1
    ? "Just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, cache: "no-store" });
  if (!r.ok) throw new Error("Request failed");
  return r.json();
}
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function Mark({ source }: { source: string }) {
  const icons: Record<string, typeof Radio> = {
    freelancer: Zap,
    himalayas: Waves,
    jobicy: BriefcaseBusiness,
    "arbeit-uk": LayersGlyph,
    "arbeit-de": LayersGlyph,
    remoteok: Radio,
    remotive: Globe2,
    squarespace: SquareStack,
    airapps: Activity,
    fsstudio: Code2,
    jobtech: Crosshair,
  };
  const Glyph = icons[source] || Radio;
  return (
    <span className={"source-mark mk-" + source}>
      <Glyph size={20} />
    </span>
  );
}
const LayersGlyph = SquareStack;
function Sparkline({ index, history }: { index: number; history: Run[] }) {
  const values = history
    .slice(0, 16)
    .reverse()
    .map((r) =>
      index === 0
        ? r.added
        : index === 1
          ? r.reports.reduce((n, s) => n + s.matched, 0)
          : index === 2
            ? r.reports.filter((s) => s.status === "ok").length
            : r.inspected,
    );
  if (values.length < 2)
    return (
      <span className="metric-symbol" aria-hidden="true">
        {index === 0 ? (
          <Radio />
        ) : index === 1 ? (
          <Crosshair />
        ) : index === 2 ? (
          <Database />
        ) : (
          <Bookmark />
        )}
      </span>
    );
  const hi = Math.max(...values, 1),
    lo = Math.min(...values, 0);
  const pts = values
    .map((v, i) =>
      [(i / (values.length - 1)) * 66, 25 - ((v - lo) / (hi - lo)) * 21].join(
        ",",
      ),
    )
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 68 28" aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function Modal({
  close,
  children,
  label,
}: {
  close: () => void;
  children: React.ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => {
      d?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-inner">
        <button
          className="icon modal-close"
          aria-label="Close details"
          onClick={close}
        >
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  );
}
function ResponseLinks({
  job,
  expanded = false,
}: {
  job: Job;
  expanded?: boolean;
}) {
  const bid = job.source === "freelancer";
  const label = bid ? "Bid on Freelancer" : "Apply on source";
  const contact = job.contact || "";
  const email = contact.startsWith("mailto:");
  const call = contact.startsWith("tel:");
  const ContactIcon = email ? Mail : call ? Phone : MessageCircle;
  return (
    <>
      <a
        className={expanded ? "primary" : "apply-link"}
        href={job.apply || job.url}
        target="_blank"
        rel="noreferrer"
        aria-label={label + " for " + job.title}
      >
        {label}
        <ExternalLink size={13} />
      </a>
      {contact && (
        <a
          className={expanded ? "control" : "contact-link"}
          href={
            email
              ? contact + "?subject=" + encodeURIComponent(job.title)
              : contact
          }
          target={email || call ? undefined : "_blank"}
          rel="noreferrer"
          aria-label={"Contact the poster of " + job.title}
        >
          <ContactIcon size={14} />
          {email ? "Email poster" : call ? "Call contact" : "Message poster"}
        </a>
      )}
    </>
  );
}

function JobHistory({
  revision,
  lookup,
  onSelect,
  now,
}: {
  revision: number;
  lookup: (id: string) => string;
  onSelect: (job: Job) => void;
  now: number;
}) {
  const [page, setPage] = useState(0),
    [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    visits: JobVisit[];
    total: number;
  } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    api<{ visits: JobVisit[]; total: number }>(
      "/api/job-history?page=" + page,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [page, revision, retry]);
  return (
    <section className="feed">
      <div className="section-head">
        <div className="section-title">
          <History />
          <h2>Opened jobs</h2>
          <span className="count">{fmt(result?.total)}</span>
        </div>
      </div>
      {error ? (
        <div className="empty">
          Couldn’t load job history.
          <button className="control" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </div>
      ) : !result ? (
        <div className="empty">Loading job history…</div>
      ) : !result.visits.length ? (
        <div className="empty">
          <History size={26} />
          <strong>No opened jobs yet</strong>
          <span>Open a job from the opportunity feed to find it here.</span>
        </div>
      ) : (
        result.visits.map((v) => (
          <article className="job" key={v.fingerprint}>
            <Mark source={v.source} />
            <div className="job-info">
              <div className="job-head">
                {v.job ? (
                  <button
                    className="job-title"
                    onClick={() => onSelect(v.job!)}
                  >
                    {v.job.title}
                  </button>
                ) : (
                  <a
                    className="job-title"
                    href={v.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {v.title}
                  </a>
                )}
              </div>
              <div className="meta">
                <a href={v.url} target="_blank" rel="noreferrer">
                  {lookup(v.source)}
                </a>
                <i />
                <time
                  dateTime={new Date(v.opened).toISOString()}
                  title={new Date(v.opened).toLocaleString()}
                >
                  Opened {ago(v.opened, now).toLowerCase()}
                </time>
              </div>
              <div className="response-links">
                {v.job ? (
                  <ResponseLinks job={v.job} />
                ) : (
                  <a
                    className="apply-link"
                    href={v.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open original listing
                    <ExternalLink size={13} />
                  </a>
                )}
              </div>
            </div>
          </article>
        ))
      )}
      {!error && result && result.total > 18 && (
        <div className="pager">
          <span>
            {page * 18 + 1}–{Math.min((page + 1) * 18, result.total)} of{" "}
            {fmt(result.total)}
          </span>
          <button
            className="control"
            disabled={!page}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={15} />
            Previous
          </button>
          <button
            className="control"
            disabled={(page + 1) * 18 >= result.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </section>
  );
}

export default function ScoutDesk() {
  const [view, setView] = useState<View>("overview"),
    [data, setData] = useState<Dashboard | null>(null),
    [now, setNow] = useState(0);
  const [jobs, setJobs] = useState<Job[]>([]),
    [total, setTotal] = useState(0),
    [page, setPage] = useState(0),
    [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(""),
    [term, setTerm] = useState(""),
    [region, setRegion] = useState(""),
    [topic, setTopic] = useState(""),
    [source, setSource] = useState(""),
    [sort, setSort] = useState("match"),
    [filters, setFilters] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [listError, setListError] = useState(false),
    [notice, setNotice] = useState(""),
    [revision, revise] = useState(0),
    [saving, setSaving] = useState("");
  const [selected, select] = useState<Job | null>(null),
    [log, setLog] = useState<Run | null>(null),
    [mobile, setMobile] = useState(false);
  const initializing = useRef(false);
  const recordingOpens = useRef(new Set<string>());
  const refresh = useCallback(async () => {
    const snapshot = await api<Dashboard>("/api/dashboard");
    setData(snapshot);
    setError("");
    return snapshot;
  }, []);
  const scan = useCallback(async () => {
    if (initializing.current) return;
    initializing.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ status: string; added?: number }>("/api/scan", {
        method: "POST",
      });
      await refresh();
      revise((v) => v + 1);
      setNotice(
        r.status === "coalesced"
          ? "A scan is already running or just finished."
          : r.status === "failed"
            ? "Scan finished. Check source errors in scan history."
            : r.status === "up to date"
              ? "All directories are within their refresh intervals."
              : "Scan finished · " +
                fmt(r.added || 0) +
                " new opportunities" +
                (r.status === "partial" ? " · some sources unavailable" : ""),
      );
    } catch {
      setError("The scan could not finish. Check the connection and retry.");
    } finally {
      setBusy(false);
      initializing.current = false;
    }
  }, [refresh]);
  useEffect(() => {
    let live = true;
    const read = async () => {
      try {
        const snapshot = await refresh();
        if (!live) return;
        if (snapshot.last && snapshot.next && snapshot.next <= Date.now())
          void scan();
      } catch {
        if (live) setError("The scanner is unavailable. Retry to reconnect.");
      }
    };
    void read();
    const t = setInterval(read, 30_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [refresh, scan]);
  useEffect(() => {
    function navFromHash() {
      const id = window.location.hash.slice(1) as View;
      setView(nav.some((x) => x.id === id) ? id : "overview");
      setPage(0);
      setMobile(false);
    }
    navFromHash();
    window.addEventListener("hashchange", navFromHash);
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.removeEventListener("hashchange", navFromHash);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(search);
      setPage(0);
    }, 220);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  const feeds =
    view === "overview" || view === "opportunities" || view === "saved";
  useEffect(() => {
    if (!feeds) return;
    const ac = new AbortController();
    const p = new URLSearchParams({
      q: term,
      region,
      topic,
      source,
      sort,
      page: String(page),
      saved: view === "saved" ? "1" : "0",
    });
    setLoading(true);
    setListError(false);
    api<{ jobs: Job[]; total: number }>("/api/jobs?" + p, { signal: ac.signal })
      .then((d) => {
        setJobs(d.jobs);
        setTotal(d.total);
        if (page > 0 && !d.jobs.length) setPage(0);
      })
      .catch(() => {
        if (!ac.signal.aborted) setListError(true);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [
    feeds,
    view,
    term,
    region,
    topic,
    source,
    sort,
    page,
    revision,
    data?.last?.finished,
    data?.total,
  ]);
  const dirs = data?.directories || [],
    lookup = (id: string) => dirs.find((d) => d.id === id)?.name || id;
  function go(v: View) {
    setView(v);
    window.location.hash = v;
    setMobile(false);
    setPage(0);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function clear() {
    setSearch("");
    setTerm("");
    setSource("");
    setTopic("");
    setRegion("");
    setPage(0);
  }
  async function markOpened(job: Job) {
    if (recordingOpens.current.has(job.id)) return;
    recordingOpens.current.add(job.id);
    try {
      const { moved } = await api<{ moved: boolean }>("/api/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: job.id }),
        keepalive: true,
      });
      revise((n) => n + 1);
      if (moved) setNotice("Moved to Job history.");
      void refresh().catch(() => {});
    } catch {
      setError("Couldn’t record this job in history. Open it again to retry.");
    } finally {
      recordingOpens.current.delete(job.id);
    }
  }
  async function save(j: Job) {
    if (saving) return;
    setSaving(j.id);
    try {
      await api("/api/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: j.id, save: !j.saved }),
      });
      setJobs((xs) =>
        xs.map((x) => (x.id === j.id ? { ...x, saved: j.saved ? 0 : 1 } : x)),
      );
      select((x) => (x?.id === j.id ? { ...x, saved: j.saved ? 0 : 1 } : x));
      await refresh();
      revise((x) => x + 1);
      setNotice(
        j.saved ? "Removed from saved opportunities." : "Opportunity saved.",
      );
    } catch {
      setError("Your bookmark could not be saved. Please retry.");
    } finally {
      setSaving("");
    }
  }
  const activeFilters = Number(!!region) + Number(!!topic) + Number(!!source);
  const activeScan = busy || data?.last?.status === "running";
  const remaining =
    data?.next && now
      ? Math.max(0, Math.round((data.next - now) / 1000))
      : null;
  const countdown =
    remaining === null
      ? "—"
      : String(Math.floor(remaining / 60)).padStart(2, "0") +
        ":" +
        String(remaining % 60).padStart(2, "0");
  const section = nav.find((x) => x.id === view)!;
  const names: Record<View, string> = {
    startups: "Startup search",
    leads: "Lead scout",
    overview: "Scouting overview",
    opportunities: "Opportunity feed",
    saved: "Saved opportunities",
    sources: "Source directory",
    "job-history": "Job history",
    history: "Scan history",
  };
  const subtitles: Record<View, string> = {
    startups:
      "Discover recently listed startups and launches. Dates show when the source published each entry.",
    leads: "Public conversations where your website skills could help.",
    overview: "Your live workspace for web and design opportunities.",
    opportunities:
      "Explore web and design work from your connected directories.",
    saved: "Revisit the opportunities you’ve bookmarked.",
    sources: "Coverage, refresh intervals and health for each job API.",
    "job-history": "Jobs you’ve opened, most recent first.",
    history: "Inspect completed scans and individual directory responses.",
  };
  const currentState = activeScan
    ? "Scanning"
    : error
      ? "Connection issue"
      : !data
        ? "Connecting"
        : data.last?.status === "failed"
          ? "Sources unavailable"
          : "Scanner online";
  return (
    <div className="shell">
      {mobile && (
        <button
          className="veil"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={"sidebar " + (mobile ? "expanded" : "")}>
        <a href="#overview" className="brand" onClick={() => go("overview")}>
          <svg className="brand-mark" width="33" height="33" viewBox="0 0 40 40" aria-hidden="true">
            <defs>
              <linearGradient id="gigs-orbit-g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#73edaf" />
                <stop offset="1" stopColor="#a99bff" />
              </linearGradient>
            </defs>
            <circle cx="20" cy="20" r="15" fill="none" stroke="url(#gigs-orbit-g)" strokeWidth="3.2" strokeLinecap="round" strokeDasharray="78.5 15.7" transform="rotate(-60 20 20)" />
            <g className="sat"><circle cx="20" cy="5" r="3.4" fill="#73edaf" /></g>
            <circle cx="20" cy="20" r="4.2" fill="currentColor" />
          </svg>
          <b>3<span>sixty</span></b>
        </a>
        <div className="nav-title">WORKSPACE</div>
        <nav>
          {nav.slice(0, 6).map(({ id, text, icon: I }) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={id === view ? "page" : undefined}
              className={id === view ? "active" : ""}
              onClick={() => go(id)}
            >
              <I />
              {text}
              {id === "saved" && !!data?.saved && <small>{data.saved}</small>}
            </a>
          ))}
        </nav>
        <div className="nav-title two">MONITORING</div>
        <nav>
          {nav.slice(6).map(({ id, text, icon: I }) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={id === view ? "page" : undefined}
              className={id === view ? "active" : ""}
              onClick={() => go(id)}
            >
              <I />
              {text}
            </a>
          ))}
        </nav>
        <div className="side-bottom">
          <div className="side-radar">
            <Radar size={19} />
          </div>
          <div>
            <strong>Scouting engine</strong>
            <span>15-minute interval</span>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="crumb">
            <button
              className="icon mobile-menu"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <SquareStack size={16} />
            <span>Workspace</span>
            <span className="slash">/</span>
            <strong>{section.text}</strong>
          </div>
          <div className="top-status">
            <span className={"status-dot " + (error ? "warn" : "")} />
            {currentState}
          </div>
          <time className="utc">
            {now
              ? new Date(now).toLocaleTimeString("en-GB", { timeZone: "UTC" })
              : "--:--:--"}{" "}
            UTC
          </time>
        </header>
        <main>
          <div className="page-head">
            <div>
              <h1>{names[view]}</h1>
              <p>{subtitles[view]}</p>
            </div>
            {view !== "startups" && view !== "leads" && (
              <button
                className="primary"
                disabled={!!activeScan}
                onClick={() => void scan()}
              >
                {activeScan ? (
                  <LoaderCircle className="spin" size={17} />
                ) : (
                  <ScanLine size={17} />
                )}{" "}
                {activeScan ? "Scanning…" : "Run scan"}
              </button>
            )}
          </div>
          {error && (
            <div className="alert" role="alert">
              {error}
              <button
                onClick={() => {
                  void refresh().catch(() =>
                    setError("The scanner is unavailable."),
                  );
                  revise((x) => x + 1);
                }}
              >
                Retry
              </button>
            </div>
          )}
          {view === "overview" && (
            <>
              <section className="telemetry">
                <div className="map-art" />
                <div className="telemetry-body">
                  <div className="overline">
                    <Radio size={15} /> SCAN TELEMETRY
                  </div>
                  <h2>Global scan monitor</h2>
                  <div className="target-line">
                    <span className="target-pin">
                      <Crosshair size={13} />
                    </span>{" "}
                    US <i /> UK <i /> Germany <i /> Europe
                  </div>
                  <div className="timings">
                    <div>
                      <span>LAST SCAN</span>
                      <b>{data?.last ? time(data.last.started) : "—"}</b>
                    </div>
                    <div>
                      <span>NEXT SCAN IN</span>
                      <b className="green">
                        {activeScan ? "Scanning" : countdown}
                      </b>
                    </div>
                  </div>
                </div>
                <span className="map-caption">
                  <span /> PRIORITY MARKETS
                </span>
              </section>
              <div className="metrics">
                {[
                  {
                    t: "Opportunities",
                    v: data?.total,
                    icon: Radio,
                    cl: "mint",
                    target: "opportunities",
                  },
                  {
                    t: "Strong matches",
                    v: data?.strong,
                    icon: Crosshair,
                    cl: "violet",
                    target: "",
                  },
                  {
                    t: "Healthy sources",
                    v: data?.active,
                    icon: Database,
                    cl: "blue",
                    target: "sources",
                  },
                  {
                    t: "Saved",
                    v: data?.saved,
                    icon: Bookmark,
                    cl: "amber",
                    target: "saved",
                  },
                ].map(({ t, v, icon: I, cl, target }, i) => (
                  <div key={t} className={"metric " + cl}>
                    <div className="metric-label">
                      <I size={15} />
                      {t}
                    </div>
                    <div className="metric-bottom">
                      <b>
                        {fmt(v)}
                        {i === 2 && data && <em>/{dirs.length}</em>}
                      </b>
                      {i === 3 ? (
                        <Bookmark className="metric-symbol" />
                      ) : (
                        <Sparkline index={i} history={data?.history || []} />
                      )}
                    </div>
                    {target && (
                      <button
                        className="metric-link"
                        aria-label={"View " + t}
                        onClick={() => go(target as View)}
                      />
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {feeds && (
            <section className="feed">
              <div className="section-head">
                <div className="section-title">
                  {view === "overview" ? (
                    <>
                      <Radio />
                      <h2>Opportunity feed</h2>
                    </>
                  ) : (
                    <>
                      <BriefcaseBusiness />
                      <h2>
                        {view === "saved" ? "Bookmarks" : "All opportunities"}
                      </h2>
                    </>
                  )}
                  <span className="count">{fmt(total)}</span>
                </div>
                <label className="sort">
                  <ArrowDownWideNarrow size={15} />
                  <select
                    aria-label="Order opportunities"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="match">Best match</option>
                    <option value="recent">Newest first</option>
                  </select>
                  <ChevronDown size={13} />
                </label>
              </div>
              <div className="toolbar">
                <label className="searchbox">
                  <Search size={17} />
                  <input
                    placeholder="Search opportunities…"
                    aria-label="Search opportunities"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button
                      className="icon"
                      aria-label="Clear search"
                      onClick={() => setSearch("")}
                    >
                      <X size={14} />
                    </button>
                  )}
                </label>
                <label className={"control region " + (region ? "chosen" : "")}>
                  <Globe2 size={15} />
                  <select
                    aria-label="Filter by region"
                    value={region}
                    onChange={(e) => {
                      setRegion(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">All regions</option>
                    {regions.map(([id, n]) => (
                      <option key={id} value={id}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={13} />
                </label>
                <button
                  className={
                    "control " + (filters || topic || source ? "chosen" : "")
                  }
                  onClick={() => setFilters((v) => !v)}
                  aria-expanded={filters}
                >
                  <SlidersHorizontal size={15} />
                  Filters{activeFilters > 0 && <span>{activeFilters}</span>}
                </button>
              </div>
              {filters && (
                <div className="advanced">
                  <label>
                    Specialty
                    <select
                      value={topic}
                      onChange={(e) => {
                        setTopic(e.target.value);
                        setPage(0);
                      }}
                    >
                      <option value="">All specialties</option>
                      {topics.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Job source
                    <select
                      value={source}
                      onChange={(e) => {
                        setSource(e.target.value);
                        setPage(0);
                      }}
                    >
                      <option value="">All sources</option>
                      {dirs.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="text-button" onClick={clear}>
                    <RotateCcw size={14} />
                    Reset
                  </button>
                </div>
              )}
              <div className="list" aria-busy={loading}>
                {listError ? (
                  <div className="empty">
                    Couldn’t load opportunities.
                    <button
                      className="control"
                      onClick={() => revise((v) => v + 1)}
                    >
                      Retry
                    </button>
                  </div>
                ) : !jobs.length ? (
                  <div className="empty">
                    <Radio size={27} />
                    <strong>
                      {loading
                        ? "Loading opportunities…"
                        : activeScan
                          ? "Scanning job directories…"
                          : view === "saved"
                            ? "No saved opportunities match this view"
                            : "No opportunities match this view"}
                    </strong>
                    <span>
                      {view === "saved"
                        ? "Use the bookmark on any opportunity to save it."
                        : activeFilters || search
                          ? "Try another search or clear your filters."
                          : "Results appear after a directory returns matching work."}
                    </span>
                    {(!!activeFilters || !!term) && (
                      <button className="control" onClick={clear}>
                        Clear filters
                      </button>
                    )}
                  </div>
                ) : (
                  jobs.map((j) => (
                    <article
                      className="job"
                      key={j.id}
                      onClick={(event) => {
                        const target = event.target;
                        if (!(target instanceof Element)) return;
                        if (target.closest("a")) {
                          void markOpened(j);
                          return;
                        }
                        if (
                          target.closest("button") &&
                          !target.closest(".job-title")
                        )
                          return;
                        if (window.getSelection()?.toString()) return;
                        select(j);
                        void markOpened(j);
                      }}
                      onAuxClick={(event) => {
                        if (
                          event.button === 1 &&
                          event.target instanceof Element &&
                          event.target.closest("a")
                        )
                          void markOpened(j);
                      }}
                    >
                      <Mark source={j.source} />
                      <div className="job-info">
                        <div className="job-head">
                          <button className="job-title">{j.title}</button>
                        </div>
                        <div className="meta">
                          <a href={j.url} target="_blank" rel="noreferrer">
                            {lookup(j.source)}
                          </a>
                          {j.company && j.company !== lookup(j.source) && (
                            <>
                              <i />
                              {j.company}
                            </>
                          )}
                          <i />
                          <MapPin size={12} />
                          {j.location || "Location unspecified"}
                        </div>
                        <div className="tags">
                          {j.tags
                            .split("|")
                            .slice(0, 3)
                            .map((t) => (
                              <button
                                key={t}
                                onClick={() => {
                                  setTopic(t);
                                  setFilters(true);
                                  setPage(0);
                                }}
                              >
                                {t}
                              </button>
                            ))}
                          {j.rate && <span className="rate">{j.rate}</span>}
                        </div>
                        <div className="response-links">
                          <ResponseLinks job={j} />
                        </div>
                      </div>
                      <div className="job-side">
                        <span
                          className={"match " + (j.score >= 80 ? "high" : "")}
                        >
                          <span className="signalbars">
                            <i />
                            <i />
                            <i />
                            <i />
                          </span>
                          {j.score >= 80 ? "Strong match" : "Relevant"}
                        </span>
                        <small>{ago(j.posted, now)}</small>
                      </div>
                      <button
                        className={"icon save " + (j.saved ? "is-saved" : "")}
                        disabled={saving === j.id}
                        aria-label={(j.saved ? "Unsave " : "Save ") + j.title}
                        onClick={() => void save(j)}
                      >
                        <Bookmark
                          size={17}
                          fill={j.saved ? "currentColor" : "none"}
                        />
                      </button>
                    </article>
                  ))
                )}
              </div>
              {total > 18 && (
                <div className="pager">
                  <span>
                    {page * 18 + 1}–{Math.min((page + 1) * 18, total)} of{" "}
                    {fmt(total)}
                  </span>
                  <button
                    className="control"
                    disabled={!page}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    <ChevronLeft size={15} />
                    Previous
                  </button>
                  <button
                    className="control"
                    disabled={(page + 1) * 18 >= total}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </section>
          )}
          {view === "startups" && <Startups />}
          {view === "leads" && <LeadScout />}
          {view === "job-history" && (
            <JobHistory
              revision={revision}
              lookup={lookup}
              onSelect={select}
              now={now}
            />
          )}
          {view === "sources" && (
            <div className="directory-grid">
              {dirs.map((d) => (
                <div className="dir-card" key={d.id}>
                  <div className="dir-top">
                    <Mark source={d.id} />
                    <span
                      className={
                        "badge " + (d.report?.status === "error" ? "warn" : "")
                      }
                    >
                      {d.report?.status === "ok"
                        ? "Healthy"
                        : d.report?.status === "error"
                          ? "Unavailable"
                          : "Awaiting scan"}
                    </span>
                  </div>
                  <h3>{d.name}</h3>
                  <span className="area">{d.area}</span>
                  <p>{d.scope}</p>
                  <div className="dir-split">
                    <span>Refresh interval</span>
                    <b>{d.interval / 60000} min</b>
                  </div>
                  <div className="dir-split">
                    <span>Last checked</span>
                    <b>{d.checked ? ago(d.checked, now) : "Pending"}</b>
                  </div>
                  {d.report && (
                    <small className="dir-note">
                      {d.report.status === "error"
                        ? d.report.note
                        : fmt(d.report.matched) +
                          " matched / " +
                          fmt(d.report.read) +
                          " inspected"}
                    </small>
                  )}
                  <a
                    className="source-link"
                    href={d.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Visit source <ExternalLink size={13} />
                  </a>
                </div>
              ))}
            </div>
          )}
          {view === "history" && (
            <section className="history feed">
              <div className="section-title">
                <History />
                <h2>Recent scans</h2>
              </div>
              {data?.history.map((r) => (
                <button
                  className="history-row"
                  onClick={() => setLog(r)}
                  key={r.id}
                >
                  <span className="history-icon">
                    <Activity />
                  </span>
                  <div>
                    <b>
                      {new Date(r.started).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}{" "}
                      · {time(r.started)}
                    </b>
                    <small>
                      {fmt(r.inspected)} listings inspected · {fmt(r.added)} new
                    </small>
                  </div>
                  <span
                    className={
                      "badge " + (r.status === "complete" ? "" : "warn")
                    }
                  >
                    {titleCase(r.status)}
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
              {!data?.history.length && (
                <div className="empty">No scans recorded yet.</div>
              )}
            </section>
          )}
        </main>
      </div>
      {selected && (
        <Modal close={() => select(null)} label="Opportunity details">
          <div className="modal-source">
            <Mark source={selected.source} />
            <a href={selected.url} target="_blank" rel="noreferrer">
              {lookup(selected.source)}
            </a>
          </div>
          <h2>{selected.title}</h2>
          <div className="detail-meta">
            {[
              selected.company,
              selected.location || "Location unspecified",
              selected.kind,
              selected.rate,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <h3>Why it matched</h3>
          <div className="tags">
            {selected.tags.split("|").map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <h3>Listing excerpt</h3>
          <p className="excerpt">
            {selected.detail ||
              "The directory provides the full description on its listing page."}
          </p>
          <small className="dim">
            Posted{" "}
            {selected.posted
              ? new Date(selected.posted).toLocaleDateString()
              : "date unavailable"}{" "}
            ·{" "}
            {selected.copies && selected.copies > 1
              ? selected.copies + " matching source records"
              : "Matched on the directory’s public API"}
          </small>
          {selected.source === "freelancer" && (
            <p className="contact-note">
              Place a bid on the project page. Freelancer opens chat when the
              client messages you or awards the project.
            </p>
          )}
          <div className="modal-actions">
            <ResponseLinks job={selected} expanded />
            <button
              className="control"
              onClick={() => void save(selected)}
              disabled={saving === selected.id}
            >
              <Bookmark size={15} />
              {selected.saved ? "Saved" : "Save"}
            </button>
          </div>
        </Modal>
      )}
      {log && (
        <Modal close={() => setLog(null)} label="Scan results">
          <div className="overline">
            <Terminal size={15} /> SCAN LOG
          </div>
          <h2>{titleCase(log.status)} scan</h2>
          <p className="dim">
            {new Date(log.started).toLocaleString()} · {fmt(log.added)} new
            opportunities
          </p>
          {log.reports.map((r) => (
            <div className="log-line" key={r.id}>
              <b>{lookup(r.id)}</b>
              <span className={"badge " + (r.status === "error" ? "warn" : "")}>
                {r.status === "waiting"
                  ? "Cached"
                  : r.status === "ok"
                    ? "Checked"
                    : r.status}
              </span>
              <small>
                {r.status === "ok"
                  ? r.read + " inspected · " + r.matched + " matched · "
                  : ""}
                {r.note}
              </small>
            </div>
          ))}
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
          <button
            className="icon"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
