"use client";
// Reads and checks a CV entirely in the browser before anything is uploaded.
// The server repeats the same checks, so this is the first gate, not the only one.
import { deepInspect, officeText, plainText, type Inflaters, type Kind } from "@/lib/hq/file-guard";

export type LocalCheck =
  | { ok: true; kind: Kind; image: boolean; text: string; pages: number }
  | { ok: false; reason: string };

async function pipe(b: Uint8Array, format: CompressionFormat) {
  const stream = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > 32 * 1024 * 1024) {
      await reader.cancel();
      throw new Error("Decompressed data too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) (out.set(c, at), (at += c.length));
  return out;
}
const browserInflate: Inflaters = { raw: (b) => pipe(b, "deflate-raw"), zlib: (b) => pipe(b, "deflate") };

/** PDF text via pdf.js in a worker. Scripts and XFA forms stay disabled. */
async function pdfLocalText(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: bytes.slice(), enableXfa: false, stopAtErrors: false, useWorkerFetch: false, disableFontFace: true });
  const doc = await task.promise;
  try {
    const pages = Math.min(doc.numPages, 20);
    const out: string[] = [];
    for (let n = 1; n <= pages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      let line = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        line += item.str;
        if (item.hasEOL) {
          out.push(line);
          line = "";
        } else if (item.str && !item.str.endsWith(" ")) line += " ";
      }
      if (line) out.push(line);
    }
    return { text: out.join("\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim(), pages: doc.numPages };
  } finally {
    await task.destroy();
  }
}

export async function checkLocally(file: File): Promise<LocalCheck> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const v = await deepInspect(bytes, file.name, browserInflate);
  if (!v.ok) return v;
  try {
    if (v.kind === "pdf") {
      const { text, pages } = await pdfLocalText(bytes);
      if (pages > 20) return { ok: false, reason: "That PDF is over 20 pages, which is longer than any CV. Upload just the CV." };
      return { ok: true, kind: v.kind, image: false, text, pages };
    }
    const text = v.kind === "docx" || v.kind === "odt" ? await officeText(bytes, v.kind, browserInflate.raw) : v.image ? "" : plainText(bytes, v.kind);
    return { ok: true, kind: v.kind, image: v.image, text, pages: 1 };
  } catch {
    // Unreadable locally: let the server's own reader (or the AI reader) try. It re-checks safety anyway.
    return { ok: true, kind: v.kind, image: v.image, text: "", pages: 1 };
  }
}
