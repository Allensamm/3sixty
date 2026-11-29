"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowLeft, Bold, Briefcase, CheckCircle2, ChevronDown, Clock, Download, Eraser, Eye, FileText,
  GraduationCap, Heading1, Heading2, Heading3, Highlighter, History, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, LoaderCircle,
  Minus, Palette, Plus, Redo2, Replace, Save, Search, Send, Sparkles, Strikethrough, Target, Underline, Undo2, UserRound, Wand2, X, XCircle, AlertTriangle,
} from "lucide-react";
import { ACCENTS, DEFAULT_SETTINGS, normalize, THEMES, type CvSettings } from "@/lib/hq/cv-doc";
import { analyze, STRONG_VERBS, type Check } from "@/lib/hq/cv-ats";
import { CvEntry, CvHeader, CvLint, lintKey } from "./cv-nodes";
import { api, ago, until } from "./api";

type StudioData = {
  kind?: string;
  job?: { title: string; company: string; url: string } | null;
  review: { id: string; status: string; target_role: string; notes: string; cv_name: string; cv_mime: string; submitted: number; due: number; delivered: number | null; reviewer: string; reviewer_note: string; draft_saved: number | null };
  user: { id: string; name: string; email: string; plan_tier: string | null; plan_until: number };
  profile: { headline?: string; years?: number; seniority?: string; targetTitles?: string[]; skills?: string[]; locations?: string[]; workMode?: string } | null;
  original: string;
  draft: { doc: unknown; settings: CvSettings; keywords: string[] };
  seeded: boolean;
  versions: { at: number; by: string; label: string; i: number }[];
};

// ── Section library: one click inserts a ready-made section ──
const T = (t: string) => (t ? [{ type: "text", text: t }] : []);
const h2 = (t: string) => ({ type: "heading", attrs: { level: 2 }, content: T(t) });
const para = (t = "") => ({ type: "paragraph", content: T(t) });
const ul = (...items: string[]) => ({ type: "bulletList", content: items.map((i) => ({ type: "listItem", content: [para(i)] })) });
const entry = (title = "", org = "", location = "", dates = "") => ({ type: "cvEntry", attrs: { title, org, location, dates } });
const SECTIONS: { label: string; icon: typeof Briefcase; content: unknown[] }[] = [
  { label: "Header", icon: UserRound, content: [{ type: "cvHeader", attrs: { name: "", headline: "", contacts: "" } }] },
  { label: "Executive summary", icon: Sparkles, content: [h2("Executive Summary"), para("")] },
  { label: "Signature achievements", icon: Target, content: [h2("Signature Achievements"), ul("", "", "")] },
  { label: "Core competencies", icon: Wand2, content: [h2("Core Competencies"), para("Strategy  •  P&L Ownership  •  M&A  •  Capital Raising  •  Board Relations  •  Org Design")] },
  { label: "Experience", icon: Briefcase, content: [h2("Professional Experience"), entry(), ul("")] },
  { label: "Role entry", icon: Briefcase, content: [entry(), ul("")] },
  { label: "Board & advisory", icon: UserRound, content: [h2("Board & Advisory Roles"), entry("Board Member", "", "", "")] },
  { label: "Education", icon: GraduationCap, content: [h2("Education"), entry("", "", "", "")] },
  { label: "Certifications", icon: CheckCircle2, content: [h2("Certifications"), ul("")] },
  { label: "Projects", icon: Briefcase, content: [h2("Selected Projects"), entry(), ul("")] },
  { label: "Publications & speaking", icon: FileText, content: [h2("Publications & Speaking"), ul("")] },
  { label: "Patents", icon: FileText, content: [h2("Patents"), ul("")] },
  { label: "Awards", icon: Sparkles, content: [h2("Awards & Recognition"), ul("")] },
  { label: "Languages", icon: FileText, content: [h2("Languages"), para("English (native)  •  ")] },
  { label: "Divider", icon: Minus, content: [{ type: "horizontalRule" }] },
];

function Btn({ on, onClick, title, children, disabled }: { on?: boolean; onClick: () => void; title: string; children: React.ReactNode; disabled?: boolean }) {
  return <button type="button" className={"st-tool" + (on ? " on" : "")} onMouseDown={(e) => e.preventDefault()} onClick={onClick} title={title} aria-label={title} disabled={disabled}>{children}</button>;
}

/** Find every occurrence of `needle` in the document's text blocks. */
function findAll(editor: Editor, needle: string, caseSensitive = false) {
  const out: { from: number; to: number }[] = [];
  if (!needle) return out;
  const n = caseSensitive ? needle : needle.toLowerCase();
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const hay = caseSensitive ? node.text : node.text.toLowerCase();
    for (let i = hay.indexOf(n); i >= 0; i = hay.indexOf(n, i + n.length)) out.push({ from: pos + i, to: pos + i + n.length });
  });
  return out;
}
function locate(editor: Editor, text: string) {
  const probe = text.replace(/^[•\s]+/, "").slice(0, 60);
  const hit = findAll(editor, probe)[0];
  if (!hit) return;
  editor.chain().focus().setTextSelection(hit).scrollIntoView().run();
}

export default function Studio({ id }: { id: string }) {
  const [data, setData] = useState<StudioData | null>(null);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<CvSettings>(DEFAULT_SETTINGS);
  const [keywords, setKeywords] = useState<string[]>([]);
  const [kwInput, setKwInput] = useState("");
  const [saved, setSaved] = useState<{ state: "idle" | "dirty" | "saving" | "saved" | "error"; at?: number }>({ state: "idle" });
  const [left, setLeft] = useState<"original" | "brief" | "versions">("original");
  const [right, setRight] = useState<"ats" | "design" | "verbs">("ats");
  const [openCheck, setOpenCheck] = useState<string | null>("keywords");
  const [find, setFind] = useState<{ open: boolean; q: string; r: string }>({ open: false, q: "", r: "" });
  const [insertOpen, setInsertOpen] = useState(false);
  const [lint, setLint] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState("");
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef({ settings, keywords });
  stateRef.current = { settings, keywords };
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3200); };

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true, defaultProtocol: "https" } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TextStyle, Color, Highlight.configure({ multicolor: true }),
      Placeholder.configure({ placeholder: ({ node }) => (node.type.name === "heading" ? "Section title" : "Write here, or press / for the section library…") }),
      CharacterCount, CvHeader, CvEntry, CvLint,
    ],
    editorProps: {
      attributes: { class: "cv-doc", spellcheck: "true" },
      handleKeyDown: (_v, e) => {
        if (e.key === "/" && !e.metaKey && !e.ctrlKey) {
          const { $from } = _v.state.selection;
          if ($from.parent.textContent === "") { setInsertOpen(true); return true; }
        }
        return false;
      },
    },
    onUpdate: () => { setSaved({ state: "dirty" }); setTick((t) => t + 1); },
  });

  // Load the review, then put its draft in the editor.
  useEffect(() => {
    api<StudioData>(`admin/studio?id=${encodeURIComponent(id)}`)
      .then((d) => { setData(d); setSettings(d.draft.settings); setKeywords(d.draft.keywords); setNote(d.review.reviewer_note || ""); })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't open this review"));
  }, [id]);
  useEffect(() => {
    if (editor && data && editor.isEmpty) {
      editor.commands.setContent(data.draft.doc as object, { emitUpdate: false });
      setTick((t) => t + 1);
      if (data.seeded) setSaved({ state: "dirty" });
    }
  }, [editor, data]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  const save = useCallback(async (label?: string) => {
    if (!editor || !data) return;
    setSaved({ state: "saving" });
    try {
      const r = await api<{ saved: number }>("admin/studio/save", { json: { id: data.review.id, doc: editor.getJSON(), ...stateRef.current, label: label ?? null } });
      setSaved({ state: "saved", at: r.saved });
      if (label) {
        const d = await api<StudioData>(`admin/studio?id=${encodeURIComponent(id)}`);
        setData((x) => (x ? { ...x, versions: d.versions } : d));
        say(`Version saved: ${label}`);
      }
    } catch (e) { setSaved({ state: "error" }); say(e instanceof Error ? e.message : "Save failed"); }
  }, [editor, data, id]);

  // Autosave 1.5s after the last change (text, design or keywords).
  useEffect(() => {
    if (saved.state !== "dirty") return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(), 1500);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [saved.state, tick, save]);
  const touch = () => { setSaved({ state: "dirty" }); setTick((t) => t + 1); };

  // Keyboard: ⌘S save version, ⌘F find, ⌘P preview.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === "s") { e.preventDefault(); void save("Manual save"); }
      if (e.key === "f") { e.preventDefault(); setFind((f) => ({ ...f, open: true })); }
      if (e.key === "p") { e.preventDefault(); void exportAs("pdf", true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // Warn before leaving with unsaved work.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (saved.state === "dirty" || saved.state === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [saved.state]);

  const ed = useEditorState({
    editor,
    selector: ({ editor: e }) => e ? ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"),
      h1: e.isActive("heading", { level: 1 }), h2: e.isActive("heading", { level: 2 }), h3: e.isActive("heading", { level: 3 }),
      ul: e.isActive("bulletList"), ol: e.isActive("orderedList"), link: e.isActive("link"), hl: e.isActive("highlight"),
      left: e.isActive({ textAlign: "left" }), center: e.isActive({ textAlign: "center" }), right: e.isActive({ textAlign: "right" }), justify: e.isActive({ textAlign: "justify" }),
      canUndo: e.can().undo(), canRedo: e.can().redo(), words: e.storage.characterCount?.words?.() ?? 0,
    }) : null,
  });

  const report = useMemo(() => {
    void tick;
    if (!editor) return null;
    return analyze(normalize(editor.getJSON()), keywords, settings.fontSize);
  }, [editor, keywords, settings.fontSize, tick]);

  const matches = useMemo(() => { void tick; return editor && find.q ? findAll(editor, find.q).length : 0; }, [editor, find.q, tick]);
  const replaceAll = () => {
    if (!editor || !find.q) return;
    const hits = findAll(editor, find.q).reverse();
    const tr = editor.state.tr;
    hits.forEach((h) => tr.insertText(find.r, h.from, h.to));
    editor.view.dispatch(tr);
    say(`Replaced ${hits.length}`);
  };

  /** Swap the first word of the current line for a strong verb. */
  const applyVerb = (verb: string) => {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const start = $from.start();
    const text = $from.parent.textContent;
    const m = text.match(/^(\s*)([A-Za-z’'-]+)/);
    if ($from.parent.isTextblock && m) editor.chain().focus().insertContentAt({ from: start + m[1].length, to: start + m[1].length + m[2].length }, verb).run();
    else editor.chain().focus().insertContent(verb + " ").run();
  };

  async function exportAs(format: "pdf" | "docx", preview = false) {
    if (!editor) return;
    setBusy(format);
    try {
      const r = await fetch("/api/hq/admin/studio/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, doc: editor.getJSON(), settings, format }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || "Export failed");
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      if (preview) window.open(url, "_blank", "noopener");
      else {
        const a = document.createElement("a");
        a.href = url;
        a.download = (r.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1]) || `CV.${format}`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { say(e instanceof Error ? e.message : "Export failed"); } finally { setBusy(""); }
  }

  async function deliver() {
    if (!editor || !data) return;
    setBusy("deliver");
    try {
      const r = await api<{ late: boolean }>("admin/studio/deliver", { json: { id: data.review.id, doc: editor.getJSON(), settings, keywords, note } });
      setSaved({ state: "saved", at: Date.now() });
      setData({ ...data, review: { ...data.review, status: "delivered", delivered: Date.now() } });
      setDeliverOpen(false);
      say(r.late ? "Delivered (after the due time). The candidate has been notified." : "Delivered on time. The candidate has been notified.");
    } catch (e) { say(e instanceof Error ? e.message : "Delivery failed"); } finally { setBusy(""); }
  }

  async function restore(i: number) {
    if (!editor || !confirm("Replace the current draft with this version? The current draft is saved as a version first.")) return;
    await save("Before restore");
    const r = await api<{ draft: StudioData["draft"] }>(`admin/studio/version?id=${encodeURIComponent(id)}&i=${i}`);
    editor.commands.setContent(r.draft.doc as object);
    setSettings(r.draft.settings); setKeywords(r.draft.keywords);
    touch();
    say("Version restored");
  }

  if (error) return <div className="st-shell st-center"><div className="hq-note">{error}</div><a className="hq-btn" href="/admin?tab=reviews"><ArrowLeft /> Back to reviews</a></div>;
  if (!data || !editor || !ed) return <div className="st-shell st-center"><LoaderCircle className="hq-spin" /> Opening CV Studio…</div>;

  const r = data.review, delivered = r.status === "delivered";
  const dueIn = r.due - now;
  const scoreColor = !report ? "var(--muted)" : report.score >= 80 ? "var(--mint)" : report.score >= 60 ? "var(--gold)" : "var(--coral)";
  const icon = (c: Check) => (c.status === "good" ? <CheckCircle2 className="g" /> : c.status === "warn" ? <AlertTriangle className="w" /> : <XCircle className="b" />);

  return (
    <div className="st-shell">
      {/* ── Top bar ── */}
      <header className="st-top">
        <a className="hq-icon-btn" href="/admin?tab=reviews" title="Back to reviews"><ArrowLeft /></a>
        <div className="st-title">
          <b>{data.user.name}</b>
          <span>{data.job ? `Tailoring for ${data.job.title} at ${data.job.company}` : r.target_role ? `Targeting ${r.target_role}` : "No target role given"} · {data.user.plan_tier ? data.user.plan_tier[0].toUpperCase() + data.user.plan_tier.slice(1) : "Trial"}</span>
        </div>
        <span className={"hq-chip " + (delivered ? "mint" : dueIn < 0 ? "coral" : dueIn < 3 * 3600_000 ? "gold" : "")}>
          <Clock style={{ width: 13 }} /> {delivered ? `Delivered ${ago(r.delivered!)} ago` : dueIn < 0 ? `Overdue by ${until(-dueIn)}` : `Due in ${until(dueIn)}`}
        </span>
        <span className="st-save">
          {saved.state === "saving" ? <><LoaderCircle className="hq-spin" /> Saving…</> : saved.state === "dirty" ? "Unsaved changes" : saved.state === "error" ? <span style={{ color: "var(--coral)" }}>Save failed</span> : saved.at || r.draft_saved ? `Saved ${ago(saved.at ?? r.draft_saved ?? 0)} ago` : "Not saved yet"}
        </span>
        <div className="st-top-actions">
          <button className="hq-btn sm" onClick={() => { const l = prompt("Name this version", "Draft " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })); if (l) void save(l); }}><Save /> Save version</button>
          <button className="hq-btn sm" onClick={() => exportAs("pdf", true)} disabled={!!busy}>{busy === "pdf" ? <LoaderCircle className="hq-spin" /> : <Eye />} Preview PDF</button>
          <button className="hq-btn sm" onClick={() => exportAs("docx")} disabled={!!busy}>{busy === "docx" ? <LoaderCircle className="hq-spin" /> : <Download />} Word</button>
          <button className="hq-btn go sm" onClick={() => setDeliverOpen(true)} disabled={delivered}><Send /> {delivered ? "Delivered" : "Deliver to candidate"}</button>
        </div>
      </header>

      <div className="st-body">
        {/* ── Left: source material ── */}
        <aside className="st-left">
          <div className="st-tabs">
            {(["original", "brief", "versions"] as const).map((t) => <button key={t} className={left === t ? "on" : ""} onClick={() => setLeft(t)}>{t === "original" ? "Original CV" : t === "brief" ? "Brief" : `Versions (${data.versions.length})`}</button>)}
          </div>
          {left === "original" && (
            <div className="st-pane">
              <div className="st-pane-head">
                <span>{r.cv_name}</span>
                <a className="hq-btn ghost sm" href={`/api/hq/review/file?id=${r.id}&which=cv`} download><Download /></a>
              </div>
              {data.original ? <pre className="st-original">{data.original}</pre> : <div className="hq-note">This file has no readable text (it may be a scan). Download it to view.</div>}
            </div>
          )}
          {left === "brief" && (
            <div className="st-pane st-brief">
              <div><span>Candidate</span><b>{data.user.name}</b><small>{data.user.email}</small></div>
              {data.job ? (
                <div><span>Tailor for this job</span><b>{data.job.title}</b><small>{data.job.company} · <a href={data.job.url} target="_blank" rel="noreferrer noopener">Open the posting</a></small></div>
              ) : <div><span>Target role</span><b>{r.target_role || "Not specified"}</b></div>}
              <div><span>Their notes</span><p>{r.notes || "No notes."}</p></div>
              {data.profile && <>
                <div><span>Seniority</span><b>{data.profile.seniority ?? "?"} · {data.profile.years ?? "?"} years</b></div>
                <div><span>Target titles</span><p>{(data.profile.targetTitles ?? []).join(", ") || "None"}</p></div>
                <div><span>Skills on file</span><p>{(data.profile.skills ?? []).slice(0, 30).join(", ") || "None"}</p></div>
                <div><span>Locations · mode</span><p>{(data.profile.locations ?? []).join(", ") || "Any"} · {data.profile.workMode ?? "any"}</p></div>
              </>}
              <div><span>Submitted</span><p>{new Date(r.submitted).toLocaleString()}</p></div>
            </div>
          )}
          {left === "versions" && (
            <div className="st-pane">
              {data.versions.length ? data.versions.map((v) => (
                <div key={v.i} className="st-version">
                  <History />
                  <div><b>{v.label}</b><small>{new Date(v.at).toLocaleString()} · {v.by}</small></div>
                  {!delivered && <button className="hq-btn ghost sm" onClick={() => restore(v.i)}>Restore</button>}
                </div>
              )) : <div className="hq-note">No saved versions yet. Use “Save version” (⌘S) to keep a snapshot you can return to.</div>}
            </div>
          )}
        </aside>

        {/* ── Center: the page ── */}
        <main className="st-center-col">
          <div className="st-toolbar">
            <Btn onClick={() => editor.chain().focus().undo().run()} title="Undo (⌘Z)" disabled={!ed.canUndo}><Undo2 /></Btn>
            <Btn onClick={() => editor.chain().focus().redo().run()} title="Redo (⌘⇧Z)" disabled={!ed.canRedo}><Redo2 /></Btn>
            <i className="st-sep" />
            <Btn on={ed.h1} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title="Large heading"><Heading1 /></Btn>
            <Btn on={ed.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="Section heading"><Heading2 /></Btn>
            <Btn on={ed.h3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title="Sub-heading"><Heading3 /></Btn>
            <i className="st-sep" />
            <Btn on={ed.bold} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold (⌘B)"><Bold /></Btn>
            <Btn on={ed.italic} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic (⌘I)"><Italic /></Btn>
            <Btn on={ed.underline} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Underline (⌘U)"><Underline /></Btn>
            <Btn on={ed.strike} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strikethrough"><Strikethrough /></Btn>
            <Btn on={ed.hl} onClick={() => editor.chain().focus().toggleHighlight({ color: "#fff3a3" }).run()} title="Highlight"><Highlighter /></Btn>
            <span className="st-colors">
              {[settings.accent, "#1d232a", "#7a1f1f"].map((c) => <button key={c} style={{ background: c }} title={`Text color ${c}`} onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setColor(c).run()} />)}
              <Btn onClick={() => editor.chain().focus().unsetColor().run()} title="Default color"><Palette /></Btn>
            </span>
            <Btn on={ed.link} onClick={() => {
              if (ed.link) return editor.chain().focus().unsetLink().run();
              const href = prompt("Link address (https://…, mailto:…)");
              if (href) editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
            }} title="Link"><Link2 /></Btn>
            <i className="st-sep" />
            <Btn on={ed.ul} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Bullets"><List /></Btn>
            <Btn on={ed.ol} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Numbered list"><ListOrdered /></Btn>
            <Btn onClick={() => editor.chain().focus().sinkListItem("listItem").run()} title="Indent (Tab)"><IndentIncrease /></Btn>
            <Btn onClick={() => editor.chain().focus().liftListItem("listItem").run()} title="Outdent (⇧Tab)"><IndentDecrease /></Btn>
            <i className="st-sep" />
            <Btn on={ed.left} onClick={() => editor.chain().focus().setTextAlign("left").run()} title="Align left"><AlignLeft /></Btn>
            <Btn on={ed.center} onClick={() => editor.chain().focus().setTextAlign("center").run()} title="Center"><AlignCenter /></Btn>
            <Btn on={ed.right} onClick={() => editor.chain().focus().setTextAlign("right").run()} title="Align right"><AlignRight /></Btn>
            <Btn on={ed.justify} onClick={() => editor.chain().focus().setTextAlign("justify").run()} title="Justify"><AlignJustify /></Btn>
            <i className="st-sep" />
            <Btn onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} title="Clear formatting"><Eraser /></Btn>
            <Btn on={find.open} onClick={() => setFind((f) => ({ ...f, open: !f.open }))} title="Find & replace (⌘F)"><Search /></Btn>
            <div className="st-insert">
              <button className="hq-btn sm" onMouseDown={(e) => e.preventDefault()} onClick={() => setInsertOpen((o) => !o)}><Plus /> Insert <ChevronDown /></button>
              {insertOpen && (
                <div className="st-menu" onMouseLeave={() => setInsertOpen(false)}>
                  {SECTIONS.map((s) => (
                    <button key={s.label} onMouseDown={(e) => e.preventDefault()} onClick={() => { editor.chain().focus().insertContent(s.content as object[]).run(); setInsertOpen(false); }}>
                      <s.icon /> {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="st-zoom">
              <button onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))} title="Zoom out">−</button>
              {Math.round(zoom * 100)}%
              <button onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))} title="Zoom in">+</button>
            </span>
          </div>
          {find.open && (
            <div className="st-find">
              <Search />
              <input autoFocus placeholder="Find" value={find.q} onChange={(e) => setFind({ ...find, q: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { const h = findAll(editor, find.q)[0]; if (h) editor.chain().focus().setTextSelection(h).scrollIntoView().run(); } }} />
              <span>{find.q ? `${matches} found` : ""}</span>
              <Replace />
              <input placeholder="Replace with" value={find.r} onChange={(e) => setFind({ ...find, r: e.target.value })} />
              <button className="hq-btn sm" onClick={replaceAll} disabled={!matches}>Replace all</button>
              <button className="hq-icon-btn" onClick={() => setFind({ open: false, q: "", r: "" })}><X /></button>
            </div>
          )}
          <div className="st-canvas">
            <div className="st-page-wrap" style={{ transform: `scale(${zoom})` }}>
              <div className={`cv-page theme-${settings.theme} m-${settings.margins}`} style={{ ["--accent" as string]: settings.accent, ["--fs" as string]: settings.fontSize + "pt" }}>
                <EditorContent editor={editor} />
              </div>
              <div className="st-pages-note">≈ {report?.pages ?? 1} page{(report?.pages ?? 1) === 1 ? "" : "s"} · {ed.words.toLocaleString("en-US")} words · dashed lines mark A4 page breaks</div>
            </div>
          </div>
        </main>

        {/* ── Right: quality & design ── */}
        <aside className="st-right">
          <div className="st-tabs">
            {(["ats", "design", "verbs"] as const).map((t) => <button key={t} className={right === t ? "on" : ""} onClick={() => setRight(t)}>{t === "ats" ? "ATS score" : t === "design" ? "Design" : "Power verbs"}</button>)}
          </div>
          {right === "ats" && report && (
            <div className="st-pane">
              <div className="st-score">
                <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="10" /><circle cx="60" cy="60" r="50" fill="none" stroke={scoreColor} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(report.score / 100) * 314} 314`} transform="rotate(-90 60 60)" /></svg>
                <div><b style={{ color: scoreColor }}>{report.score}</b><span>ATS & quality</span></div>
              </div>
              <div className="st-stats"><span><b>{report.words}</b> words</span><span><b>{report.pages}</b> pages</span><span><b>{report.bullets}</b> bullets</span></div>
              <label className="st-toggle"><input type="checkbox" checked={lint} onChange={(e) => { setLint(e.target.checked); editor.view.dispatch(editor.state.tr.setMeta(lintKey, { on: e.target.checked })); }} /> Underline weak phrases & “I/my” in the page</label>
              <div className="st-kw">
                <span className="st-label">Target keywords</span>
                <div className="st-chips">
                  {keywords.map((k) => (
                    <span key={k} className={"st-chip " + (report.found.includes(k) ? "hit" : "miss")}>
                      {report.found.includes(k) ? <CheckCircle2 /> : <XCircle />}{k}
                      <button onClick={() => { setKeywords(keywords.filter((x) => x !== k)); touch(); }} aria-label={`Remove ${k}`}><X /></button>
                    </span>
                  ))}
                </div>
                <form onSubmit={(e) => { e.preventDefault(); const add = kwInput.split(",").map((s) => s.trim()).filter(Boolean); if (add.length) { setKeywords([...new Set([...keywords, ...add])]); setKwInput(""); touch(); } }}>
                  <input placeholder="Add keywords from the job ad (comma-separated)" value={kwInput} onChange={(e) => setKwInput(e.target.value)} />
                </form>
              </div>
              {report.checks.map((c) => (
                <div key={c.id} className={"st-check " + c.status}>
                  <button onClick={() => setOpenCheck(openCheck === c.id ? null : c.id)}>{icon(c)}<b>{c.label}</b><ChevronDown className={openCheck === c.id ? "up" : ""} /></button>
                  {openCheck === c.id && (
                    <div className="st-check-body">
                      <p>{c.detail}</p>
                      {c.items?.length ? <ul>{c.items.map((it, i) => <li key={i} onClick={() => locate(editor, it)} title="Show in the CV">{it}</li>)}</ul> : null}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {right === "design" && (
            <div className="st-pane st-design">
              <span className="st-label">Template</span>
              <div className="st-themes">
                {THEMES.map((t) => (
                  <button key={t.id} className={settings.theme === t.id ? "on" : ""} onClick={() => { setSettings({ ...settings, theme: t.id }); touch(); }}>
                    <span className={`st-thumb theme-${t.id}`} style={{ ["--accent" as string]: settings.accent }}><i /><i /><i /><i /></span>
                    <b>{t.name}</b><small>{t.note}</small>
                  </button>
                ))}
              </div>
              <span className="st-label">Accent color</span>
              <div className="st-accents">
                {ACCENTS.map((c) => <button key={c} className={settings.accent === c ? "on" : ""} style={{ background: c }} onClick={() => { setSettings({ ...settings, accent: c }); touch(); }} aria-label={c} />)}
                <input type="color" value={settings.accent} onChange={(e) => { setSettings({ ...settings, accent: e.target.value }); touch(); }} title="Custom color" />
              </div>
              <span className="st-label">Body size · {settings.fontSize}pt</span>
              <input type="range" min={9} max={12} step={0.5} value={settings.fontSize} onChange={(e) => { setSettings({ ...settings, fontSize: Number(e.target.value) }); touch(); }} />
              <span className="st-label">Margins</span>
              <div className="st-seg">
                {(["narrow", "normal", "wide"] as const).map((m) => <button key={m} className={settings.margins === m ? "on" : ""} onClick={() => { setSettings({ ...settings, margins: m }); touch(); }}>{m}</button>)}
              </div>
              <div className="hq-note" style={{ fontSize: 12.5 }}>The PDF and Word files are rebuilt from this page with real, selectable text: single column, standard headings, no tables or images, so ATS parsers read every line.</div>
            </div>
          )}
          {right === "verbs" && (
            <div className="st-pane">
              <p className="st-help">Put the cursor in a bullet and click a verb: it replaces the bullet’s first word.</p>
              <div className="st-verbs">{STRONG_VERBS.map((v) => <button key={v} onMouseDown={(e) => e.preventDefault()} onClick={() => applyVerb(v)}>{v}</button>)}</div>
              <span className="st-label" style={{ marginTop: 16 }}>Impact formula</span>
              <p className="st-help"><b>Verb</b> + <b>what</b> + <b>how</b> + <b>measurable result</b>.<br />“Rebuilt the onboarding flow with a 3-step KYC, cutting drop-off 38% and adding $2.1M monthly volume.”</p>
              <span className="st-label">Ways to quantify</span>
              <p className="st-help">Revenue or cost (₦/$), % change, time saved, team or budget size, users or customers, ranking, deals closed, uptime, NPS, headcount hired.</p>
            </div>
          )}
        </aside>
      </div>

      {deliverOpen && report && (
        <>
          <div className="hq-drawer-veil" onClick={() => setDeliverOpen(false)} />
          <aside className="hq-drawer" role="dialog" aria-modal="true">
            <div className="hq-drawer-head"><button className="hq-icon-btn hq-close" onClick={() => setDeliverOpen(false)} aria-label="Close"><X /></button>
              <span className="hq-kicker">Deliver reviewed CV</span><h2>Send to {data.user.name}</h2></div>
            <div className="hq-drawer-body">
              <div className="st-score sm">
                <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="10" /><circle cx="60" cy="60" r="50" fill="none" stroke={scoreColor} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(report.score / 100) * 314} 314`} transform="rotate(-90 60 60)" /></svg>
                <div><b style={{ color: scoreColor }}>{report.score}</b><span>ATS & quality</span></div>
              </div>
              {report.checks.filter((c) => c.status === "bad").length > 0 && (
                <div className="hq-note" style={{ borderColor: "rgba(255,138,101,.4)" }}>Still red: {report.checks.filter((c) => c.status === "bad").map((c) => c.label).join(", ")}. You can deliver anyway.</div>
              )}
              <p style={{ margin: 0, color: "var(--soft)" }}>They’ll get a <b>PDF</b> and an editable <b>Word</b> file in their CV studio, a notification, and an email if email is set up. Your note appears with the files.</p>
              <label className="hq-label">Note to the candidate</label>
              <textarea className="hq-input" rows={6} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed and why: e.g. rebuilt the summary around your fintech scale-ups, quantified 9 bullets, moved certifications up for the roles you’re targeting…" />
              <button className="hq-btn go lg" onClick={deliver} disabled={busy === "deliver"}>{busy === "deliver" ? <LoaderCircle className="hq-spin" /> : <Send />} Deliver PDF + Word</button>
            </div>
          </aside>
        </>
      )}
      {toast && <div className="hq-toast">{toast}</div>}
    </div>
  );
}
