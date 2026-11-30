"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, FileUp, LoaderCircle, ScanSearch, XCircle } from "lucide-react";
import type { CheckResult } from "@/lib/hq/cv-check";
import { checkLocally } from "../jobs/cv-local";

const MIME: Record<string, string> = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

/** Free ATS check: the CV is read in the browser; only its text and the job description are sent. Nothing is stored. */
export function AtsTool() {
  const [cv, setCv] = useState({ text: "", name: "", mime: "text/plain" });
  const [job, setJob] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [res, setRes] = useState<CheckResult | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const out = useRef<HTMLDivElement>(null);

  async function load(f: File) {
    setErr(""); setBusy("Reading your CV on your device…");
    const r = await checkLocally(f).catch(() => ({ ok: false as const, reason: "That file couldn’t be read. Try a PDF or Word file, or paste the text." }));
    setBusy("");
    if (!r.ok) return setErr(r.reason);
    if (r.image || r.text.trim().length < 150) return setErr("No readable text found: this looks like a scan or image. ATS software can’t read it either. Export your CV as a text-based PDF or Word file.");
    setCv({ text: r.text, name: f.name, mime: MIME[r.kind] ?? "text/plain" });
  }

  async function run() {
    setErr(""); setRes(null); setBusy("Checking your CV against the job…");
    try {
      const r = await fetch("/api/hq/tools/ats-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cvText: cv.text, cvName: cv.name, mime: cv.mime, jobText: job, jobTitle: title }) });
      const d = (await r.json().catch(() => ({}))) as { result?: CheckResult; error?: string };
      if (!r.ok || !d.result) throw new Error(d.error || "The check failed. Please try again.");
      setRes(d.result);
      setTimeout(() => out.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) { setErr(e instanceof Error ? e.message : "The check failed."); } finally { setBusy(""); }
  }

  const ready = cv.text.trim().length >= 150 && job.trim().length >= 150;
  const color = !res ? "" : res.verdict === "strong" ? "var(--mint)" : res.verdict === "borderline" ? "var(--gold)" : "var(--coral)";
  const icon = (s: string) => (s === "pass" ? <CheckCircle2 className="ok" /> : s === "warn" ? <AlertTriangle className="warn" /> : <XCircle className="bad" />);

  return (
    <div className="ats">
      <div className="ats-grid">
        <div className="ats-box">
          <div className="ats-box-head"><b>1. Your CV</b>
            <button className="hq-btn sm" onClick={() => file.current?.click()} disabled={!!busy}><FileUp /> Upload PDF or Word</button>
          </div>
          {cv.name && <small className="ats-file">{cv.name} · read on your device · {cv.text.split(/\s+/).filter(Boolean).length} words</small>}
          <textarea className="hq-input" rows={14} value={cv.text} placeholder="…or paste your CV text here" aria-label="Your CV text"
            onChange={(e) => setCv({ text: e.target.value, name: "", mime: "text/plain" })} />
          <input ref={file} type="file" hidden accept=".pdf,.docx,.txt,.md,.rtf,.odt" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} />
        </div>
        <div className="ats-box">
          <div className="ats-box-head"><b>2. The job</b></div>
          <input className="hq-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Job title, e.g. Senior Product Designer" aria-label="Job title" />
          <textarea className="hq-input" rows={12} value={job} onChange={(e) => setJob(e.target.value)} placeholder="Paste the full job description, including requirements" aria-label="Job description" />
        </div>
      </div>
      <div className="ats-run">
        <button className="hq-btn go lg" onClick={run} disabled={!ready || !!busy}>{busy ? <LoaderCircle className="hq-spin" /> : <ScanSearch />} {busy || "Check my CV"}</button>
        <small>{ready ? "Free. Nothing is stored." : "Add your CV and the job description (a few lines at least) to run the check."}</small>
      </div>
      {err && <div className="hq-note" style={{ borderColor: "rgba(255,143,107,.4)" }}>{err}</div>}

      {res && (
        <div className="cc ats-result" ref={out}>
          <div className="cc-score">
            <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="10" /><circle className="cc-arc" cx="60" cy="60" r="50" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(res.score / 100) * 314} 314`} transform="rotate(-90 60 60)" /></svg>
            <div><b style={{ color }}>{res.score}%</b><span>{res.verdict === "strong" ? "Likely shortlisted" : res.verdict === "borderline" ? "Borderline" : "Likely filtered out"}</span></div>
          </div>
          <p className="cc-verdict">{res.verdictText}</p>
          <div className="cc-bars">
            {res.steps.map((s) => (
              <details key={s.id} className={"cc-bar " + s.status} open={s.status === "fail"}>
                <summary><span>{icon(s.status)} {s.label}</span><i><u style={{ width: s.score + "%" }} /></i><em>{s.score}%</em></summary>
                <ul>{s.details.map((d) => <li key={d}>{d}</li>)}</ul>
              </details>
            ))}
          </div>
          {res.keywords.length > 0 && (
            <div className="cc-kw">
              <h4>Keywords from the job description</h4>
              <div>{res.keywords.map((k) => <span key={k.word} className={"cc-k " + (k.found ? "hit" : "miss") + (k.required ? " req" : "")}>{k.found ? <CheckCircle2 /> : <XCircle />}{k.word}{k.required && <sup>req</sup>}</span>)}</div>
            </div>
          )}
          {res.fixes.length > 0 && (
            <div className="cc-fixes">
              <h4>What to change, in order</h4>
              {res.fixes.map((f, i) => (
                <div key={i} className={"cc-fix " + f.priority}><span>{i + 1}</span><div><b>{f.title}<em>{f.priority}</em></b><p>{f.how}</p></div></div>
              ))}
              <p className="cc-honest">Only add what’s true: interviews and reference checks test every line.</p>
            </div>
          )}
          <div className="hq-doc-cta" style={{ margin: 0 }}>
            <div><b>Want roles your CV already fits?</b><p>3sixty finds live roles matched to your CV, runs this check on each one, and has real experts fix your CV. 10 days free, no card.</p></div>
            <Link href="/signup" className="hq-btn go">Start free <ArrowRight /></Link>
          </div>
        </div>
      )}
    </div>
  );
}
