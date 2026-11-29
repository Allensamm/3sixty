// The CV Studio document model. The editor (Tiptap) saves its JSON; everything that
// leaves the studio (PDF, Word, the user's preview) is rebuilt from that JSON through
// normalize(), which only keeps the node and mark types listed here. Nothing the
// editor stores is ever rendered as raw HTML.

export type Theme = "executive" | "modern" | "classic" | "compact";
export type CvSettings = { theme: Theme; accent: string; fontSize: number; margins: "narrow" | "normal" | "wide" };
export const DEFAULT_SETTINGS: CvSettings = { theme: "executive", accent: "#1f3a5f", fontSize: 10.5, margins: "normal" };
export const THEMES: { id: Theme; name: string; note: string }[] = [
  { id: "executive", name: "Executive", note: "Serif headings, accent rules. Board-level, timeless." },
  { id: "modern", name: "Modern", note: "Clean sans-serif, colored section titles." },
  { id: "classic", name: "Classic", note: "Centered, traditional, all serif." },
  { id: "compact", name: "Compact", note: "Dense sans-serif for long careers on fewer pages." },
];
export const ACCENTS = ["#1f3a5f", "#0f5132", "#5b2a86", "#7a1f1f", "#1c1c1c", "#0b5e7a", "#8a5a00"];

export type Run = { t: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; href?: string; color?: string; hl?: string };
export type Align = "left" | "center" | "right" | "justify";
export type Block =
  | { k: "header"; name: string; headline: string; contacts: string[] }
  | { k: "h"; level: 1 | 2 | 3; runs: Run[]; align: Align }
  | { k: "p"; runs: Run[]; align: Align }
  | { k: "li"; ordered: boolean; n: number; depth: number; runs: Run[] }
  | { k: "entry"; title: string; org: string; location: string; dates: string }
  | { k: "hr" };

type J = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type?: string; attrs?: Record<string, unknown> }[]; content?: J[] };

const HEX = /^#[0-9a-f]{3,8}$/i;
const str = (v: unknown, max = 400) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max) : "");
const safeHref = (v: unknown) => {
  const s = str(v, 500).trim();
  if (/^mailto:[^\s]+$/i.test(s) || /^tel:[+\d\s()-]+$/i.test(s)) return s;
  if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
  if (/^(www\.|linkedin\.com|github\.com)[^\s]*$/i.test(s)) return "https://" + s;
  return undefined;
};
const align = (v: unknown): Align => (v === "center" || v === "right" || v === "justify" ? v : "left");

export function settingsOf(v: unknown): CvSettings {
  const o = (v && typeof v === "object" ? v : {}) as Partial<CvSettings>;
  return {
    theme: THEMES.some((t) => t.id === o.theme) ? (o.theme as Theme) : DEFAULT_SETTINGS.theme,
    accent: typeof o.accent === "string" && HEX.test(o.accent) ? o.accent : DEFAULT_SETTINGS.accent,
    fontSize: typeof o.fontSize === "number" && o.fontSize >= 8.5 && o.fontSize <= 13 ? o.fontSize : DEFAULT_SETTINGS.fontSize,
    margins: o.margins === "narrow" || o.margins === "wide" ? o.margins : "normal",
  };
}

function runs(nodes: J[] | undefined): Run[] {
  const out: Run[] = [];
  for (const n of nodes ?? []) {
    if (n.type === "hardBreak") { out.push({ t: "\n" }); continue; }
    if (n.type !== "text" || !n.text) continue;
    const r: Run = { t: str(n.text, 5000) };
    for (const m of n.marks ?? []) {
      if (m.type === "bold") r.b = true;
      else if (m.type === "italic") r.i = true;
      else if (m.type === "underline") r.u = true;
      else if (m.type === "strike") r.s = true;
      else if (m.type === "link") { const h = safeHref(m.attrs?.href); if (h) r.href = h; }
      else if (m.type === "textStyle" && typeof m.attrs?.color === "string" && HEX.test(m.attrs.color)) r.color = m.attrs.color;
      else if (m.type === "highlight") r.hl = typeof m.attrs?.color === "string" && HEX.test(m.attrs.color) ? m.attrs.color : "#fff3a3";
    }
    out.push(r);
  }
  return out;
}

/** Flatten editor JSON into a short list of safe, typed blocks. */
export function normalize(doc: unknown): Block[] {
  const out: Block[] = [];
  const list = (node: J, ordered: boolean, depth: number) => {
    let n = typeof node.attrs?.start === "number" ? node.attrs.start : 1;
    for (const item of node.content ?? []) {
      if (item.type !== "listItem") continue;
      const own: Run[] = [];
      for (const child of item.content ?? []) {
        if (child.type === "paragraph" || child.type === "heading") {
          if (own.length) own.push({ t: " " });
          own.push(...runs(child.content));
        }
      }
      out.push({ k: "li", ordered, n: n++, depth: Math.min(depth, 2), runs: own });
      for (const child of item.content ?? [])
        if (child.type === "bulletList" || child.type === "orderedList") list(child, child.type === "orderedList", depth + 1);
    }
  };
  const walk = (nodes: J[] | undefined) => {
    for (const n of nodes ?? []) {
      if (out.length > 2000) return;
      switch (n.type) {
        case "cvHeader":
          out.push({
            k: "header",
            name: str(n.attrs?.name, 120),
            headline: str(n.attrs?.headline, 200),
            contacts: str(n.attrs?.contacts, 600).split(/\s*[|·•]\s*/).map((c) => c.trim()).filter(Boolean).slice(0, 8),
          });
          break;
        case "cvEntry":
          out.push({ k: "entry", title: str(n.attrs?.title, 160), org: str(n.attrs?.org, 160), location: str(n.attrs?.location, 120), dates: str(n.attrs?.dates, 80) });
          break;
        case "heading": {
          const level = n.attrs?.level === 1 ? 1 : n.attrs?.level === 3 ? 3 : 2;
          out.push({ k: "h", level, runs: runs(n.content), align: align(n.attrs?.textAlign) });
          break;
        }
        case "paragraph":
          out.push({ k: "p", runs: runs(n.content), align: align(n.attrs?.textAlign) });
          break;
        case "bulletList":
        case "orderedList":
          list(n, n.type === "orderedList", 0);
          break;
        case "horizontalRule":
          out.push({ k: "hr" });
          break;
        case "blockquote":
          walk(n.content);
          break;
      }
    }
  };
  walk((doc as J)?.content);
  return out;
}

export const plain = (rs: Run[]) => rs.map((r) => r.t).join("");

/** Plain text of the whole CV, used by the ATS checks and search. */
export function docText(blocks: Block[]) {
  return blocks
    .map((b) =>
      b.k === "header" ? [b.name, b.headline, ...b.contacts].join("\n")
        : b.k === "entry" ? [b.title, b.org, b.location, b.dates].filter(Boolean).join(" · ")
          : b.k === "hr" ? "" : (b.k === "li" ? "• " : "") + plain(b.runs),
    )
    .join("\n");
}

export const safeFileName = (name: string, ext: string) =>
  (name.normalize("NFKD").replace(/[^\w\s.-]/g, "").trim().replace(/\s+/g, "_").slice(0, 60) || "CV") + "." + ext;
