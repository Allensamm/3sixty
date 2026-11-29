import { inflateRawSync, inflateSync } from "node:zlib";
import { deepInspect, MAX_CV_BYTES, officeText, plainText, type Inflaters, type Kind } from "./file-guard";
import { pdfText, readable } from "./cv-text";

export class IntakeError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const LIMIT = { maxOutputLength: 32 * 1024 * 1024 };
const nodeInflate: Inflaters = {
  raw: async (b) => inflateRawSync(b, LIMIT),
  zlib: async (b) => inflateSync(b, LIMIT),
};

export type Intake = {
  bytes: Buffer;
  name: string;
  mime: string;
  kind: Kind;
  image: boolean;
  /** Best text we have: the server's own extraction, else the text the browser extracted. */
  text: string;
};

/** Safe filename for storage and Content-Disposition. */
export const safeName = (n: string, fallback = "CV") =>
  (n.normalize("NFKC").replace(/[^\w.\- ()]+/g, "_").replace(/^\.+/, "").slice(0, 100) || fallback).trim();

/**
 * Re-check an uploaded CV on the server (the browser check can be bypassed),
 * then extract its text. `clientText` is what the browser read locally; it is
 * only used when the server can't read the format as well (PDFs with complex fonts).
 */
export async function intake(file: File, clientText = ""): Promise<Intake> {
  if (file.size > MAX_CV_BYTES) throw new IntakeError(413, "CVs up to 6 MB, please.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const name = safeName(file.name);
  const v = await deepInspect(new Uint8Array(bytes), name, nodeInflate);
  if (!v.ok) throw new IntakeError(422, v.reason);
  let text = "";
  try {
    if (v.kind === "pdf") text = pdfText(bytes);
    else if (v.kind === "docx" || v.kind === "odt") text = await officeText(new Uint8Array(bytes), v.kind, nodeInflate.raw);
    else if (!v.image) text = plainText(new Uint8Array(bytes), v.kind);
  } catch {
    text = "";
  }
  const client = clientText.slice(0, 100_000).trim();
  if (!readable(text) && readable(client)) text = client;
  return { bytes, name, mime: v.mime, kind: v.kind, image: v.image, text };
}
