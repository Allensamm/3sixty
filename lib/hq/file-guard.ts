/**
 * CV file guard. Runs in the browser before upload and again on the server
 * (never trust the client). It decides the real type from the file's bytes, not
 * its name, and rejects content that can carry active code.
 *
 * Isomorphic: Uint8Array and TextDecoder only. No Node or DOM APIs.
 */
export const MAX_CV_BYTES = 6 * 1024 * 1024;
export const ACCEPT = ".pdf,.docx,.doc,.odt,.rtf,.txt,.md,.jpg,.jpeg,.png,.webp";

export type Kind = "pdf" | "docx" | "odt" | "doc" | "rtf" | "text" | "jpeg" | "png" | "webp";
export type Verdict =
  | { ok: true; kind: Kind; mime: string; image: boolean; warnings: string[] }
  | { ok: false; reason: string };

const MIME: Record<Kind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text",
  doc: "application/msword",
  rtf: "application/rtf",
  text: "text/plain",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
const EXT: Record<Kind, string[]> = {
  pdf: ["pdf"], docx: ["docx"], odt: ["odt"], doc: ["doc"], rtf: ["rtf"],
  text: ["txt", "md"], jpeg: ["jpg", "jpeg"], png: ["png"], webp: ["webp"],
};

const latin1 = (b: Uint8Array, start = 0, end = b.length) => {
  let s = "";
  for (let i = start; i < Math.min(end, b.length); i += 8192)
    s += String.fromCharCode(...b.subarray(i, Math.min(i + 8192, end, b.length)));
  return s;
};
const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((x, i) => b[at + i] === x);
const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

function sniff(b: Uint8Array): Kind | "zip" | "exe" | "markup" | null {
  if (starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (starts(b, [0x50, 0x4b, 0x03, 0x04])) return "zip";
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "doc"; // OLE2
  if (starts(b, [0x7b, 0x5c, 0x72, 0x74, 0x66])) return "rtf"; // {\rtf
  if (starts(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  if (starts(b, [0x4d, 0x5a]) || starts(b, [0x7f, 0x45, 0x4c, 0x46]) || starts(b, [0xcf, 0xfa, 0xed, 0xfe]) || starts(b, [0xfe, 0xed, 0xfa, 0xcf]) || starts(b, [0xca, 0xfe, 0xba, 0xbe]))
    return "exe";
  const head = latin1(b, 0, 512).replace(/^﻿|^ï»¿/, "").trimStart().toLowerCase();
  if (/^(<!doctype|<html|<svg|<\?xml|<script|<\?php|#!)/.test(head)) return "markup";
  return null;
}

type ZipEntry = { name: string; method: number; size: number; packed: number; offset: number };
/** List zip entries from the central directory, without decompressing anything. */
export function zipEntries(b: Uint8Array): ZipEntry[] | null {
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--)
    if (u32(b, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) return null;
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || u32(b, p) !== 0x02014b50) return null;
    const nameLen = u16(b, p + 28);
    out.push({
      name: dec.decode(b.subarray(p + 46, p + 46 + nameLen)),
      method: u16(b, p + 10),
      packed: u32(b, p + 20),
      size: u32(b, p + 24),
      offset: u32(b, p + 42),
    });
    p += 46 + nameLen + u16(b, p + 30) + u16(b, p + 32);
  }
  return out;
}
/** The raw (still compressed) bytes of one zip entry. */
export function zipData(b: Uint8Array, e: ZipEntry) {
  const start = e.offset + 30 + u16(b, e.offset + 26) + u16(b, e.offset + 28);
  return b.subarray(start, start + e.packed);
}

/** PDF names can be hex-escaped (/J#61vaScript): normalize before matching. */
const pdfNames = (s: string) => s.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
export const PDF_DANGER = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData|GoToE)\b/;

/** Scan PDF text (raw file, or a decompressed stream) for active content. */
export function pdfThreat(text: string): string | null {
  const t = pdfNames(text);
  const m = PDF_DANGER.exec(t);
  if (m) return `This PDF contains active content (${m[1]}). Export it again with “Save as PDF” or “Print to PDF” and re-upload.`;
  if (/\/Encrypt\b/.test(t)) return "This PDF is password-protected or encrypted. Remove the protection and upload it again.";
  return null;
}

export function inspect(bytes: Uint8Array, filename: string): Verdict {
  if (!bytes.length) return { ok: false, reason: "That file is empty." };
  if (bytes.length > MAX_CV_BYTES) return { ok: false, reason: "CVs up to 6 MB, please." };
  const ext = (filename.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1] ?? "").replace("jpeg", "jpg");
  const sniffed = sniff(bytes);
  if (sniffed === "exe") return { ok: false, reason: "That file is a program, not a CV. It was blocked." };
  if (sniffed === "markup") return { ok: false, reason: "Web pages, SVGs and scripts can't be uploaded. Use PDF, Word or text." };

  let kind: Kind | null = sniffed === "zip" ? null : sniffed;
  const warnings: string[] = [];

  if (sniffed === "zip") {
    const entries = zipEntries(bytes);
    if (!entries) return { ok: false, reason: "That document is damaged and can't be read." };
    if (entries.length > 2000) return { ok: false, reason: "That document has too many parts to be a CV." };
    const total = entries.reduce((n, e) => n + e.size, 0);
    if (total > 60 * 1024 * 1024 || entries.some((e) => e.packed > 0 && e.size / e.packed > 200 && e.size > 1024 * 1024))
      return { ok: false, reason: "That document expands to an unsafe size and was blocked." };
    const names = entries.map((e) => e.name);
    if (names.includes("word/document.xml")) kind = "docx";
    else if (names.includes("content.xml") && names.includes("mimetype")) kind = "odt";
    else return { ok: false, reason: "That zip file isn't a Word or OpenDocument CV." };
    if (names.some((n) => /vbaProject\.bin$|vbaData\.xml$|^basic\/|\/macros?\//i.test(n)))
      return { ok: false, reason: "This document contains macros. Save it as a regular .docx (or PDF) and upload again." };
    if (names.some((n) => /(^|\/)(embeddings|activeX|ObjectReplacements)\/|\.(exe|dll|js|vbs|bat|cmd|ps1|jar|scr|msi|hta)$/i.test(n)))
      return { ok: false, reason: "This document has embedded objects or files. Remove them, or export to PDF, and upload again." };
    // Remote templates and OLE links are a known way to pull in code when the file is opened.
    // Relationship files are checked for remote templates/objects in deepInspect (they're compressed).
  }

  if (!kind) {
    // No signature: accept only clean UTF-8 text.
    if (bytes.includes(0)) return { ok: false, reason: "That file type isn't supported. Use PDF, Word (.docx/.doc), ODT, RTF, text or an image." };
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { ok: false, reason: "That text file isn't valid UTF-8. Save it as UTF-8 or use PDF/Word." };
    }
    kind = "text";
  }

  if (ext && !EXT[kind].includes(ext) && !(kind === "text" && !["pdf", "docx", "doc", "odt", "rtf"].includes(ext)))
    return { ok: false, reason: `That file says .${ext} but is really a ${kind.toUpperCase()} file. Rename it or export it again.` };

  if (kind === "pdf") {
    const threat = pdfThreat(latin1(bytes));
    if (threat) return { ok: false, reason: threat };
    if (/\/ObjStm\b/.test(latin1(bytes))) warnings.push("pdf-object-streams");
  }
  if (kind === "doc") {
    const raw = latin1(bytes);
    const wide = (s: string) => s.split("").join("\0");
    // Storage names only macro-enabled files have (body text saying "VBA" must not trip this).
    if (raw.includes(wide("_VBA_PROJECT")) || raw.includes(wide("_VBA_PROJECT_CUR")))
      return { ok: false, reason: "This Word document contains macros. Save it as .docx or PDF and upload again." };
    if (raw.includes(wide("ObjectPool")))
      return { ok: false, reason: "This Word document has embedded objects. Save it as .docx or PDF and upload again." };
  }
  if (kind === "rtf" && /\\(objdata|objocx|objemb|objlink|objautlink|object)\b/i.test(latin1(bytes)))
    return { ok: false, reason: "This RTF file has embedded objects, which can carry code. Save it as .docx or PDF and upload again." };

  return { ok: true, kind, mime: MIME[kind], image: kind === "jpeg" || kind === "png" || kind === "webp", warnings };
}

/** Text from formats that need no decompression: RTF, legacy .doc (best effort) and plain text. */
export function plainText(bytes: Uint8Array, kind: Kind): string {
  if (kind === "text") return new TextDecoder().decode(bytes);
  if (kind === "rtf") {
    let s = latin1(bytes);
    s = s.replace(/\{\\\*[^{}]*\}/g, "").replace(/\{\\(fonttbl|colortbl|stylesheet|info|pict)[\s\S]*?\}\s*/g, "");
    return s
      .replace(/\\par[d]?\b ?/g, "\n").replace(/\\tab\b ?/g, "\t")
      .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((+n + 65536) % 65536))
      .replace(/\\[a-z]+-?\d* ?/gi, "").replace(/[{}]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  }
  if (kind === "doc") {
    // Word 97 stores body text as UTF-16LE or 8-bit runs. Keep long readable runs.
    const wide = new TextDecoder("utf-16le").decode(bytes).match(/[\p{L}\p{N}\p{P}\p{Zs}\r\n\t]{20,}/gu) ?? [];
    const narrow = latin1(bytes).match(/[\x20-\x7e\r\n\t]{30,}/g) ?? [];
    const pick = wide.join("\n").length > narrow.join("\n").length ? wide : narrow;
    return pick.join("\n").replace(/\r/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  return "";
}

const xmlText = (xml: string, para: RegExp) =>
  xml.replace(/<w:tab\/>|<text:tab\/>/g, "\t").replace(/<w:br[^>]*\/>|<text:line-break\/>/g, "\n").replace(para, "\n")
    .replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
/** Text of DOCX/ODT given a raw-deflate decompressor for the environment. */
export async function officeText(bytes: Uint8Array, kind: "docx" | "odt", inflate: (b: Uint8Array) => Promise<Uint8Array>) {
  const entries = zipEntries(bytes) ?? [];
  const e = entries.find((x) => x.name === (kind === "docx" ? "word/document.xml" : "content.xml"));
  if (!e) return "";
  const raw = zipData(bytes, e);
  const data = e.method === 0 ? raw : e.method === 8 ? await inflate(raw) : new Uint8Array();
  return xmlText(new TextDecoder().decode(data), kind === "docx" ? /<\/w:p>/g : /<\/text:(p|h)>/g);
}

export type Inflaters = {
  /** Raw DEFLATE (zip entries). */
  raw: (b: Uint8Array) => Promise<Uint8Array>;
  /** zlib-wrapped DEFLATE (PDF FlateDecode streams). */
  zlib: (b: Uint8Array) => Promise<Uint8Array>;
};
const REMOTE = "This document links to an outside template or object. Save a clean copy and upload again.";

/**
 * inspect() plus the checks that need decompression: Word/ODT relationship files
 * and compressed PDF object streams, where active content can hide.
 */
export async function deepInspect(bytes: Uint8Array, filename: string, inflate: Inflaters): Promise<Verdict> {
  const v = inspect(bytes, filename);
  if (!v.ok) return v;
  try {
    if (v.kind === "docx" || v.kind === "odt") {
      for (const e of (zipEntries(bytes) ?? []).filter((e) => /\.rels$|^META-INF\/manifest\.xml$|^content\.xml$/.test(e.name))) {
        if (e.size > 8 * 1024 * 1024) continue;
        const raw = zipData(bytes, e);
        const xml = latin1(e.method === 0 ? raw : e.method === 8 ? await inflate.raw(raw) : new Uint8Array());
        if (/TargetMode="External"/.test(xml) && /(attachedTemplate|oleObject|\/frame"|subDocument|aFChunk)/.test(xml)) return { ok: false, reason: REMOTE };
        if (v.kind === "odt" && /<(draw:object|office:script|script:)/.test(xml))
          return { ok: false, reason: "This document contains scripts or embedded objects. Export it to PDF and upload again." };
      }
    }
    if (v.kind === "pdf") {
      const text = latin1(bytes);
      const re = /(?<!end)stream\r?\n/g;
      let m: RegExpExecArray | null,
        budget = 40 * 1024 * 1024,
        n = 0;
      while ((m = re.exec(text)) && n++ < 3000 && budget > 0) {
        const start = m.index + m[0].length,
          end = text.indexOf("endstream", start);
        if (end < 0) break;
        const dict = text.slice(Math.max(0, m.index - 400), m.index);
        re.lastIndex = end + 9; // past "endstream"
        // Only object streams and uncompressed-content dictionaries can hold actions.
        if (!/\/FlateDecode/.test(dict) || !/\/Type\s*\/ObjStm/.test(dict)) continue;
        const out = await inflate.zlib(bytes.subarray(start, end)).catch(() => new Uint8Array());
        budget -= out.length;
        const threat = pdfThreat(latin1(out));
        if (threat) return { ok: false, reason: threat };
      }
    }
  } catch {
    return { ok: false, reason: "That file couldn't be checked safely, so it was blocked. Try exporting it to PDF." };
  }
  return v;
}
