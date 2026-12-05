"use client";
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Check, Clock, Download, FileText, IdCard, LoaderCircle, MessagesSquare, Sparkles, Target } from "lucide-react";

type Kind = "cv" | "tailor" | "linkedin" | "call" | "prep";
type Item = { kind: Kind; label: string; used: number; allowed: number; unlimited: boolean; hours: number };
type Benefits = { active: boolean; tier: string; rewrite: boolean; items: Item[] };
type Req = { id: string; kind: Kind; status: string; target_role: string; submitted: number; due: number; delivered: number | null; reviewer_note: string; result_name: string | null; link: string | null };

const ICON: Record<Kind, typeof Sparkles> = { cv: FileText, tailor: Target, linkedin: IdCard, call: MessagesSquare, prep: CalendarClock };
const HOW: Record<Kind, string> = {
  cv: "Send your CV and target role from CV studio.",
  tailor: "Open any job and choose “Have 3sixty tailor my CV”.",
  linkedin: "Share your profile link below.",
  call: "Tell us when suits you and what to cover.",
  prep: "Automatic: mark an application as “Interview” and notes are on the way.",
};

async function post(body: FormData) {
  const r = await fetch("/api/hq/review", { method: "POST", body, cache: "no-store" });
  const out = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(out.error || "Request failed");
}

/** Every plan benefit with its allowance, what's used this period, and how to request it. */
export function PlanBenefits({ say, go }: { say: (m: string) => void; go: (v: "resumes" | "matches" | "applications") => void }) {
  const [data, setData] = useState<Benefits | null>(null);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [open, setOpen] = useState<Kind | null>(null);
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    try {
      const [benefits, reviews] = await Promise.all([
        fetch("/api/hq/benefits", { cache: "no-store" }),
        fetch("/api/hq/reviews", { cache: "no-store" }),
      ]);
      if (!benefits.ok || !reviews.ok) throw new Error();
      const [b, r] = await Promise.all([benefits.json() as Promise<Benefits>, reviews.json() as Promise<{ reviews: Req[] }>]);
      setData(b); setReqs(r.reviews); setNow(Date.now()); setLoadError(false);
    } catch { setLoadError(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function request(kind: Kind) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("kind", kind);
      if (kind === "linkedin") fd.append("link", link.trim());
      fd.append("notes", notes.trim());
      await post(fd);
      say("Request received. 3sixty is on it.");
      setOpen(null); setLink(""); setNotes("");
      await load();
    } catch (e) { say(e instanceof Error ? e.message : "Request failed"); } finally { setBusy(false); }
  }

  if (loadError) return <section className="hq-panel hq-panel-body" role="status"><p>Your benefits couldn’t load.</p><button className="hq-btn sm" onClick={load}>Try again</button></section>;
  if (!data) return <section className="hq-panel"><div className="hq-panel-body"><LoaderCircle className="hq-spin" /></div></section>;
  const items = data.items.filter((i) => i.allowed > 0);
  const locked = data.items.filter((i) => i.allowed <= 0);
  return (
    <section className="hq-panel pb">
      <div className="hq-panel-head"><Sparkles style={{ width: 17, color: "var(--mint)" }} /><h2>Your plan benefits</h2><div className="right"><span className="hq-chip">{data.tier} · resets every 30 days</span></div></div>
      <div className="pb-grid">
        {items.map((i) => {
          const I = ICON[i.kind];
          const left = i.unlimited ? Infinity : Math.max(0, i.allowed - i.used);
          return (
            <div key={i.kind} className={"pb-item" + (left === 0 ? " spent" : "")}>
              <div className="pb-top"><I /><b>{i.label === "LinkedIn profile review" && data.rewrite ? "LinkedIn review & rewrite" : i.label}</b></div>
              <div className="pb-count">{i.unlimited ? <><strong>Unlimited</strong><small>{i.used} this period</small></> : <><strong>{left} left</strong><small>{i.used} of {i.allowed} used</small></>}</div>
              {i.allowed > 0 && !i.unlimited && <i className="pb-bar"><u style={{ width: `${Math.min(100, (i.used / i.allowed) * 100)}%` }} /></i>}
              <small className="pb-how"><Clock style={{ width: 12 }} /> {i.kind === "call" ? `Time confirmed within ${i.hours}h` : `Delivered within ${i.hours}h`}. {HOW[i.kind]}</small>
              {left > 0 && data.active && (
                i.kind === "cv" ? <button className="hq-btn sm" onClick={() => go("resumes")}>Request review</button>
                  : i.kind === "tailor" ? <button className="hq-btn sm" onClick={() => go("matches")}>Pick a job</button>
                    : i.kind === "prep" ? <button className="hq-btn sm ghost" onClick={() => go("applications")}>Applications</button>
                      : <button className="hq-btn sm" onClick={() => setOpen(open === i.kind ? null : i.kind)}>{i.kind === "linkedin" ? "Request review" : "Book my call"}</button>
              )}
            </div>
          );
        })}
      </div>
      {open && (
        <div className="hq-panel-body pb-form">
          {open === "linkedin" && <label className="hq-label">Your LinkedIn profile<input className="hq-input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.linkedin.com/in/yourname" /></label>}
          <label className="hq-label">{open === "call" ? "Times that suit you (with your time zone) and what you’d like to cover" : "Anything 3sixty should know? (optional)"}
            <textarea className="hq-input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={open === "call" ? "e.g. Weekdays after 6pm WAT. Salary negotiation for a Senior PM offer." : "Roles you’re targeting, what you want people to notice…"} />
          </label>
          <button className="hq-btn primary sm" style={{ justifySelf: "start" }} disabled={busy || (open === "call" && notes.trim().length < 10)} onClick={() => request(open)}>{busy ? <LoaderCircle className="hq-spin" /> : <Check />} Send request</button>
        </div>
      )}
      {locked.length > 0 && <p className="pb-locked">Not in {data.tier}: {locked.map((l) => l.label).join(", ")}. Upgrade below to add them.</p>}
      {reqs.length > 0 && (
        <div className="pb-reqs">
          <h4>Your requests</h4>
          {reqs.slice(0, 12).map((r) => {
            const I = ICON[r.kind ?? "cv"];
            const late = r.status !== "delivered" && now > r.due;
            return (
              <div key={r.id} className="pb-req">
                <I />
                <div>
                  <b>{data.items.find((x) => x.kind === (r.kind ?? "cv"))?.label}{r.target_role ? ` · ${r.target_role}` : ""}</b>
                  <small>{r.status === "delivered" ? `Delivered ${new Date(r.delivered!).toLocaleString()}` : r.status === "cancelled" ? "Cancelled" : `${r.status === "in_review" ? "In progress" : "Received"} · due ${new Date(r.due).toLocaleString()}${late ? " (running late, we’re on it)" : ""}`}</small>
                  {r.status === "delivered" && r.reviewer_note && <p>{r.reviewer_note}</p>}
                </div>
                {r.status === "delivered" && r.result_name && <a className="hq-btn ghost sm" href={`/api/hq/review/file?id=${r.id}&which=result`} download><Download /></a>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
