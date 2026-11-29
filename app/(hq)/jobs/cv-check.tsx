"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, FileSearch, LoaderCircle, RefreshCw, ScanSearch, Upload, XCircle } from "lucide-react";
import { checkLocally } from "./cv-local";

type Step = { id: string; label: string; status: "pass" | "warn" | "fail"; score: number; summary: string; details: string[] };
type Fix = { priority: "high" | "medium" | "low"; title: string; how: string };
type Result = {
  score: number; verdict: "strong" | "borderline" | "unlikely"; verdictText: string; steps: Step[];
  keywords: { word: string; required: boolean; found: boolean }[]; fixes: Fix[];
  posting: { source: "live" | "stored"; words: number }; cv: { name: string; words: number; pages: number }; at: number;
};

// The order mirrors the real screening pipeline: read the posting, parse the CV, rank by keywords,
// apply knock-out requirements, check the title, then the human skim.
const STAGES = [
  { id: "posting", label: "Reading the full job posting", note: "Pulled live from the employer’s job system" },
  { id: "parse", label: "Parsing your CV like an ATS", note: "File type, sections, dates, contact details, layout" },
  { id: "keywords", label: "Matching keywords", note: "Required skills count double, as in keyword-ranking ATS" },
  { id: "requirements", label: "Checking must-have requirements", note: "Years, degree, certifications, languages" },
  { id: "title", label: "Checking the job title", note: "Recruiters search by title first" },
  { id: "skim", label: "Running the recruiter skim test", note: "Structure, numbers, action verbs, length" },
  { id: "verdict", label: "Simulating the screen", note: "Would this CV be shortlisted?" },
];

async function post<T>(path: string, body: unknown | FormData): Promise<T> {
  const fd = body instanceof FormData;
  const r = await fetch("/api/hq/" + path, { method: "POST", headers: fd ? undefined : { "Content-Type": "application/json" }, body: fd ? body : JSON.stringify(body), cache: "no-store" });
  const out = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(out.error || "Something went wrong");
  return out as T;
}

export function CvCheck({ roleId, title, onClose, say }: { roleId: string; title: string; onClose: () => void; say: (m: string) => void }) {
  const [stage, setStage] = useState(0);
  const [res, setRes] = useState<{ result: Result; previous: { score: number } | null } | null>(null);
  const [err, setErr] = useState("");
  const [uploading, setUploading] = useState("");
  const [run, setRun] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  // Run the check; reveal stages one by one so the user can follow each test.
  useEffect(() => {
    let alive = true;
    setRes(null); setErr(""); setStage(0);
    const started = Date.now();
    const req = post<{ result: Result; previous: { score: number } | null }>("jobs/check", { role_id: roleId });
    const timer = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 650);
    req.then(async (r) => {
      const wait = Math.max(0, STAGES.length * 650 - (Date.now() - started));
      await new Promise((ok) => setTimeout(ok, wait));
      if (!alive) return;
      clearInterval(timer); setStage(STAGES.length); setRes(r);
    }).catch((e) => { if (alive) { clearInterval(timer); setErr(e instanceof Error ? e.message : "Check failed"); } });
    return () => { alive = false; clearInterval(timer); };
  }, [roleId, run]);

  async function reupload(f: File) {
    setUploading("Checking the file on your device…");
    const local = await checkLocally(f).catch(() => ({ ok: false as const, reason: "That file couldn't be checked safely. Try exporting it to PDF." }));
    if (!local.ok) { setUploading(""); return say(local.reason); }
    setUploading("Reading your updated CV…");
    const fd = new FormData();
    fd.append("file", f);
    if (local.text) fd.append("clientText", local.text.slice(0, 100_000));
    try { await post("cv", fd); say("Updated CV saved. Re-checking it against this job…"); setRun((n) => n + 1); }
    catch (e) { say(e instanceof Error ? e.message : "Upload failed"); } finally { setUploading(""); }
  }

  const r = res?.result;
  const stepFor = (id: string) => r?.steps.find((s) => s.id === id);
  const color = !r ? "var(--muted)" : r.verdict === "strong" ? "var(--mint)" : r.verdict === "borderline" ? "var(--gold)" : "var(--coral)";
  const icon = (s?: Step) => (!s ? <CheckCircle2 className="ok" /> : s.status === "pass" ? <CheckCircle2 className="ok" /> : s.status === "warn" ? <AlertTriangle className="warn" /> : <XCircle className="bad" />);

  return (
    <div className="cc">
      <div className="cc-head">
        <FileSearch />
        <div><b>CV check for this job</b><span>{title}</span></div>
        <button className="hq-btn ghost sm" onClick={onClose}>Close</button>
      </div>

      <ol className="cc-stages">
        {STAGES.map((s, i) => {
          const st = stepFor(s.id);
          const done = i < stage || !!r;
          return (
            <li key={s.id} className={(done ? "done" : i === stage ? "now" : "wait") + (st ? " " + st.status : "")}>
              <span className="cc-ico">{done ? icon(st) : i === stage ? <LoaderCircle className="hq-spin" /> : <span className="cc-dot" />}</span>
              <div>
                <b>{s.label}{st && <em>{st.score}%</em>}</b>
                <small>{st ? st.summary : s.id === "posting" && r ? (r.posting.source === "live" ? `Full posting read live (${r.posting.words} words)` : "Used the saved copy of the posting") : s.note}</small>
              </div>
            </li>
          );
        })}
      </ol>
      {err && <div className="hq-note" style={{ borderColor: "rgba(255,143,107,.4)" }}>{err}</div>}

      {r && (
        <div className="cc-result">
          <div className="cc-score">
            <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="10" /><circle className="cc-arc" cx="60" cy="60" r="50" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(r.score / 100) * 314} 314`} transform="rotate(-90 60 60)" /></svg>
            <div>
              <b style={{ color }}>{r.score}%</b>
              <span>{r.verdict === "strong" ? "Likely shortlisted" : r.verdict === "borderline" ? "Borderline" : "Likely filtered out"}</span>
              {res?.previous && <small className={r.score >= res.previous.score ? "up" : "down"}>{r.score >= res.previous.score ? "▲" : "▼"} {Math.abs(r.score - res.previous.score)} since your last check ({res.previous.score}%)</small>}
            </div>
          </div>
          <p className="cc-verdict">{r.verdictText}</p>

          <div className="cc-bars">
            {r.steps.map((s) => (
              <details key={s.id} className={"cc-bar " + s.status}>
                <summary><span>{s.label}</span><i><u style={{ width: s.score + "%" }} /></i><em>{s.score}%</em></summary>
                <ul>{s.details.map((d) => <li key={d}>{d}</li>)}</ul>
              </details>
            ))}
          </div>

          {r.keywords.length > 0 && (
            <div className="cc-kw">
              <h4>Keywords from the posting</h4>
              <div>{r.keywords.map((k) => <span key={k.word} className={"cc-k " + (k.found ? "hit" : "miss") + (k.required ? " req" : "")} title={k.required ? "Required" : "Nice to have"}>{k.found ? <CheckCircle2 /> : <XCircle />}{k.word}{k.required && <sup>req</sup>}</span>)}</div>
            </div>
          )}

          {r.fixes.length > 0 ? (
            <div className="cc-fixes">
              <h4>What to change, in order</h4>
              {r.fixes.map((f, i) => (
                <div key={i} className={"cc-fix " + f.priority}>
                  <span>{i + 1}</span>
                  <div><b>{f.title}<em>{f.priority}</em></b><p>{f.how}</p></div>
                </div>
              ))}
              <p className="cc-honest">Only add what’s true: interviews and reference checks test every line.</p>
            </div>
          ) : <div className="hq-note">No changes needed for this job. Your CV is ready to send.</div>}

          <div className="cc-actions">
            <button className="hq-btn go" onClick={() => fileRef.current?.click()} disabled={!!uploading}>{uploading ? <LoaderCircle className="hq-spin" /> : <Upload />} {uploading || "Upload my edited CV and re-check"}</button>
            <button className="hq-btn ghost sm" onClick={() => setRun((n) => n + 1)}><RefreshCw /> Run again</button>
          </div>
          <p className="cc-method"><ScanSearch /> Method: the same order real screening uses: an ATS parses the file, ranks candidates by keyword match against the posting’s requirements, applies knock-out criteria, then a recruiter skims. Every result above points to a specific line or word, not a guess. <ArrowRight style={{ width: 12 }} /> Make the high-priority fixes first.</p>
        </div>
      )}
      <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.doc,.txt,.rtf,.odt,.md" onChange={(e) => { const f = e.target.files?.[0]; if (f) void reupload(f); e.target.value = ""; }} />
    </div>
  );
}
