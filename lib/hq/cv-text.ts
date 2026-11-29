import { inflateRawSync, inflateSync } from "node:zlib";

export const MAX_CV_BYTES = 6 * 1024 * 1024;

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff)))
    .replace(/&amp;/g, "&");

/** Read one entry from a zip archive using its central directory. */
export function unzipEntry(buf: Buffer, name: string): Buffer | null {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(p + 10),
      size = buf.readUInt32LE(p + 20),
      nameLen = buf.readUInt16LE(p + 28),
      extraLen = buf.readUInt16LE(p + 30),
      commentLen = buf.readUInt16LE(p + 32),
      local = buf.readUInt32LE(p + 42);
    const entry = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    if (entry === name) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: 40 * 1024 * 1024 });
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

export function docxText(buf: Buffer) {
  const xml = unzipEntry(buf, "word/document.xml")?.toString("utf8");
  if (!xml) return "";
  return decodeXml(
    xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function pdfString(s: string) {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c: string) =>
    /^[0-7]/.test(c)
      ? String.fromCharCode(parseInt(c, 8))
      : ({ n: "\n", r: "", t: "\t", b: "", f: "", "(": "(", ")": ")", "\\": "\\" } as Record<string, string>)[c],
  );
}
/**
 * Best-effort text from simple PDFs (text operators in Flate streams).
 * PDFs with embedded font encodings need the AI reader instead.
 */
export function pdfText(buf: Buffer) {
  const raw = buf.toString("latin1");
  const chunks: string[] = [];
  const re = /(?<!end)stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) && chunks.length < 4000) {
    const start = m.index + m[0].length,
      end = raw.indexOf("endstream", start);
    if (end < 0) break;
    const dict = raw.slice(Math.max(0, m.index - 300), m.index);
    let body = buf.subarray(start, end);
    if (/FlateDecode/.test(dict))
      try {
        body = inflateSync(body, { maxOutputLength: 8 * 1024 * 1024 });
      } catch {
        re.lastIndex = end + 9; // past "endstream"
        continue;
      }
    const text = body.toString("latin1");
    if (!/\bBT\b/.test(text)) {
      re.lastIndex = end + 9; // past "endstream"
      continue;
    }
    for (const block of text.match(/BT[\s\S]*?ET/g) ?? []) {
      let line = "";
      for (const op of block.matchAll(/\((?:\\.|[^\\)])*\)\s*(?:Tj|'|")|\[(?:[^\]]*)\]\s*TJ|T\*|Td|TD/g)) {
        const s = op[0];
        if (/^(?:T\*|Td|TD)$/.test(s)) {
          line += "\n";
          continue;
        }
        for (const part of s.matchAll(/\((?:\\.|[^\\)])*\)|(-?\d+(?:\.\d+)?)/g))
          if (part[0].startsWith("(")) line += pdfString(part[0].slice(1, -1));
          else if (Number(part[1]) < -180) line += " ";
      }
      chunks.push(line);
    }
    re.lastIndex = end + 9; // past "endstream"
  }
  return chunks
    .join("\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** True when extracted text looks like real prose rather than glyph soup. */
export function readable(text: string) {
  if (text.length < 200) return false;
  const words = text.match(/[A-Za-z]{3,}/g)?.length ?? 0;
  return words > 40 && words / text.split(/\s+/).length > 0.45;
}
