// Serve pdf.js's worker from /public so the browser can read PDFs locally before upload.
import { copyFile } from "node:fs/promises";
await copyFile(
  new URL("../node_modules/pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url),
  new URL("../public/pdf.worker.min.mjs", import.meta.url),
);
