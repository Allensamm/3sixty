"use client";
import { useEffect, useCallback, useRef, useState } from "react";
import { Bell, ExternalLink, Radio, Radar, ScanLine } from "lucide-react";
import type { LeadFeed, LeadKind } from "../lib/leads/intent";

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error("Lead scout unavailable");
  return response.json();
}
function since(timestamp: number) {
  const m = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  return m < 1
    ? "just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
export default function LeadScout() {
  const [feed, setFeed] = useState<LeadFeed | null>(null),
    [filter, setFilter] = useState<LeadKind | "all">("all");
  const [stream, setStream] = useState(true),
    [state, setState] = useState("connecting"),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [alerts, setAlerts] = useState(false);
  const known = useRef<Set<string> | null>(null),
    pending = useRef(false),
    alive = useRef(false),
    notify = useRef(false);
  const read = useCallback(async () => {
    const data = await request<LeadFeed>("leads");
    if (!alive.current) return;
    const previous = known.current;
    const fresh = previous ? data.leads.filter((l) => !previous.has(l.id)) : [];
    known.current = new Set(data.leads.map((l) => l.id));
    setFeed(data);
    if (fresh.length) {
      setNotice(
        fresh.length === 1
          ? "New lead from " + fresh[0].author
          : fresh.length + " new leads",
      );
      if (
        notify.current &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          const n = new Notification(
            "3sixty · " +
              (fresh.length === 1
                ? "New website lead"
                : fresh.length + " new leads"),
            { body: fresh[0].evidence, tag: "3sixty-leads" },
          );
          n.onclick = () => {
            window.focus();
            n.close();
          };
        } catch {
          /* The in-app notice remains available. */
        }
      }
    }
  }, []);
  const scan = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await request("public-scout", "POST");
      await request("lead-scan", "POST");
      await read();
      if (alive.current) setError("");
    } catch {
      if (alive.current)
        setError("The public scan could not finish. You can retry it here.");
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }, [read]);
  useEffect(() => {
    alive.current = true;
    const remember =
      localStorage.getItem("3sixty-lead-alerts") === "on" &&
      "Notification" in window &&
      Notification.permission === "granted";
    notify.current = remember;
    setAlerts(remember);
    void read().catch(() =>
      setError("Couldn’t load leads. Retry the scan to reconnect."),
    );
    void scan();
    const t = setInterval(() => void scan(), 60_000);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [read, scan]);
  useEffect(() => {
    if (!stream) return;
    setState("connecting");
    const worker = new Worker(new URL("./lead-worker.ts", import.meta.url));
    const queue = new Set<string>();
    let flushing = false,
      active = true;
    async function flush() {
      if (!active || flushing || !queue.size) return;
      flushing = true;
      const uris = Array.from(queue).slice(0, 25);
      try {
        await request("lead-live", "POST", { uris });
        for (const uri of uris) queue.delete(uri);
        if (active) await read();
      } catch {
        if (active) setError("Live matches are queued for another attempt.");
      } finally {
        flushing = false;
      }
    }
    worker.onmessage = (e) => {
      if (e.data.state) setState(e.data.state);
      if (typeof e.data.uri === "string") {
        queue.add(e.data.uri);
        void flush();
      }
    };
    worker.onerror = () => setState("unavailable");
    const timer = setInterval(() => void flush(), 5000);
    return () => {
      active = false;
      worker.terminate();
      clearInterval(timer);
    };
  }, [stream, read]);
  async function toggleAlerts() {
    if (!("Notification" in window)) {
      setNotice("This browser supports in-app lead alerts only.");
      return;
    }
    try {
      const enabled =
        !alerts && (await Notification.requestPermission()) === "granted";
      notify.current = enabled;
      setAlerts(enabled);
      localStorage.setItem("3sixty-lead-alerts", enabled ? "on" : "off");
      setNotice(
        enabled
          ? "Desktop alerts enabled while Lead scout is open."
          : alerts
            ? "Desktop alerts paused."
            : "Allow notifications in your browser to receive desktop alerts.",
      );
    } catch {
      setNotice("Use the in-app feed for alerts in this browser.");
    }
  }
  const leads =
    feed?.leads.filter((l) => filter === "all" || l.kind === filter) ?? [];
  return (
    <div className="leads-view">
      <section className="lead-monitor">
        <div className="lead-monitor-head">
          <div>
            <Radio size={20} />
            <h2>Public post monitor</h2>
          </div>
          <button
            className="primary"
            onClick={() => void scan()}
            disabled={busy}
          >
            <ScanLine size={16} />
            {busy ? "Checking sources…" : "Check now"}
          </button>
        </div>
        <div className="lead-controls">
          <label>
            <input
              type="checkbox"
              checked={stream}
              onChange={(e) => setStream(e.target.checked)}
            />{" "}
            Live Bluesky stream
          </label>
          <span className="lead-health">{stream ? state : "paused"}</span>
          <button aria-pressed={alerts} onClick={() => void toggleAlerts()}>
            <Bell size={15} />
            {alerts ? "Desktop alerts on" : "Enable desktop alerts"}
          </button>
        </div>
        <p className="lead-cadence">
          Bluesky streams while this view is open. Other feeds refresh here
          every minute. Background scans are scheduled every 15 minutes.
        </p>
        {!!feed?.checks.length && (
          <div className="lead-checks">
            {feed.checks.map((c) => (
              <span key={c.source}>
                {c.source} · {c.status === "ok" ? "checked" : c.status}{" "}
                {since(c.checked)}
              </span>
            ))}
          </div>
        )}
      </section>
      {error && (
        <div className="alert" role="alert">
          {error}
          <button onClick={() => void scan()}>Retry</button>
        </div>
      )}
      {notice && (
        <p className="lead-notice" role="status">
          {notice}
        </p>
      )}
      <section className="feed leads-feed">
        <div className="lead-filters" aria-label="Filter lead type">
          {(
            [
              ["all", "All leads"],
              ["request", "Asked for help"],
              ["launch", "Possible launch needs"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {leads.map((l) => (
          <article className="lead-card" key={l.id}>
            <div className="lead-byline">
              <strong>{l.author}</strong>
              <span>
                {l.source} · posted{" "}
                <time
                  dateTime={new Date(l.posted).toISOString()}
                  title={new Date(l.posted).toLocaleString()}
                >
                  {since(l.posted)}
                </time>
              </span>
            </div>
            <div className="lead-tags">
              <span className={"badge " + (l.kind === "launch" ? "warn" : "")}>
                {l.kind === "request"
                  ? "Asked for help"
                  : "Possible launch need"}
              </span>
              <span>{l.specialty}</span>
            </div>
            <blockquote>{l.evidence}</blockquote>
            <div className="lead-advice">
              <b>{l.model ? "AI suggestion" : "Suggested approach"}</b>
              <p>{l.advice}</p>
            </div>
            <div className="lead-footer">
              <a href={l.url} target="_blank" rel="noopener noreferrer">
                Open original post <ExternalLink size={14} />
              </a>
              <small>Found {since(l.seen)}</small>
            </div>
          </article>
        ))}
        {!leads.length && (
          <div className="empty">
            <Radar />
            <strong>
              {!feed
                ? "Loading public posts…"
                : filter === "all"
                  ? "Waiting for a qualifying post"
                  : "No matches for this filter"}
            </strong>
            {feed && (
              <span>
                Recent matches appear with the public post and a suggested next
                step.
              </span>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
