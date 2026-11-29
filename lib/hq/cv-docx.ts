import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, LevelFormat, Packer, Paragraph, ShadingType, TabStopType, TextRun,
} from "docx";
import type { Align, Block, CvSettings, Run } from "./cv-doc";

// Word version of the CV: native headings, real bullets, right-aligned dates on a
// tab stop, no tables or text boxes (the things ATS parsers trip over).
const A4_W = 11906;
const MARGIN_PT = { narrow: 30, normal: 42, wide: 56 } as const;
const hex = (c: string) => c.replace("#", "").slice(0, 6).toUpperCase();
const ALIGN: Record<Align, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED,
};

export async function cvDocx(blocks: Block[], s: CvSettings, title: string) {
  const serif = s.theme === "executive" || s.theme === "classic";
  const headFont = serif ? "Cambria" : "Calibri";
  const bodyFont = s.theme === "classic" ? "Cambria" : "Calibri";
  const half = (pt: number) => Math.round(pt * 2);
  const fs = s.fontSize + 0.5; // Word's Calibri/Cambria read slightly smaller than the PDF fonts.
  const centered = s.theme === "executive" || s.theme === "classic";
  const marginTw = (MARGIN_PT[s.margins] + 4) * 20;
  const right = A4_W - marginTw * 2;
  const accent = hex(s.accent);
  const gap = (pt: number) => Math.round(pt * 20);

  const run = (r: Run, extra: Partial<ConstructorParameters<typeof TextRun>[0] & object> = {}) =>
    new TextRun({
      text: r.t === "\n" ? "" : r.t,
      break: r.t === "\n" ? 1 : undefined,
      bold: r.b, italics: r.i, strike: r.s, underline: r.u ? {} : undefined,
      color: r.color ? hex(r.color) : undefined,
      shading: r.hl ? { type: ShadingType.CLEAR, fill: hex(r.hl), color: "auto" } : undefined,
      font: bodyFont, size: half(fs),
      ...(extra as object),
    });
  const runs = (rs: Run[], extra = {}) =>
    rs.map((r) => (r.href ? new ExternalHyperlink({ link: r.href, children: [run(r, { ...extra, underline: r.u ? {} : undefined })] }) : run(r, extra)));

  let orderedInstance = 0;
  const children: Paragraph[] = [];
  for (const b of blocks) {
    switch (b.k) {
      case "header":
        if (b.name)
          children.push(new Paragraph({ alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: gap(2) },
            children: [new TextRun({ text: b.name, bold: true, font: headFont, size: half(fs * 2.3), color: s.theme === "modern" ? accent : "111111", characterSpacing: s.theme === "classic" ? 30 : 0 })] }));
        if (b.headline)
          children.push(new Paragraph({ alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: gap(3) },
            children: [new TextRun({ text: b.headline, font: bodyFont, size: half(fs * 1.12), color: accent })] }));
        children.push(new Paragraph({
          alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: gap(8) },
          border: { bottom: { style: BorderStyle.SINGLE, size: s.theme === "modern" ? 16 : 6, color: accent, space: 6 } },
          children: b.contacts.flatMap((c, j) => {
            const href = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c) ? "mailto:" + c : /^(https?:\/\/|www\.|linkedin\.com|github\.com)/i.test(c) ? (c.startsWith("http") ? c : "https://" + c) : null;
            const t = new TextRun({ text: c, font: bodyFont, size: half(fs * 0.9), color: "4A525A" });
            return [...(j ? [new TextRun({ text: "   ·   ", font: bodyFont, size: half(fs * 0.9), color: "8A9299" })] : []), href ? new ExternalHyperlink({ link: href, children: [t] }) : t];
          }),
        }));
        break;
      case "h":
        if (b.level === 2)
          children.push(new Paragraph({
            alignment: s.theme === "classic" ? AlignmentType.CENTER : AlignmentType.LEFT,
            spacing: { before: gap(fs * 1.1), after: gap(fs * 0.35) }, keepNext: true,
            border: s.theme === "modern" ? undefined : { bottom: { style: BorderStyle.SINGLE, size: 5, color: s.theme === "classic" ? "333333" : accent, space: 2 } },
            children: runs(b.runs.map((r) => ({ ...r, t: r.t.toUpperCase() })), { bold: true, font: headFont, size: half(fs * 1.08), color: s.theme === "classic" ? "111111" : accent, characterSpacing: 20 }),
          }));
        else
          children.push(new Paragraph({ alignment: ALIGN[b.align], keepNext: true, spacing: { before: gap(b.level === 1 ? fs : fs * 0.55), after: gap(2) },
            children: runs(b.runs, { bold: true, font: headFont, size: half(fs * (b.level === 1 ? 1.55 : 1.03)) }) }));
        break;
      case "p":
        children.push(new Paragraph({ alignment: ALIGN[b.align], spacing: { before: gap(fs * 0.28) }, children: runs(b.runs) }));
        break;
      case "li":
        if (b.ordered && b.n === 1) orderedInstance++;
        children.push(new Paragraph({
          numbering: { reference: b.ordered ? "cv-numbers" : "cv-bullets", level: b.depth, instance: b.ordered ? orderedInstance : 0 },
          spacing: { before: gap(fs * 0.16) }, children: runs(b.runs),
        }));
        break;
      case "entry":
        children.push(new Paragraph({
          keepNext: true, spacing: { before: gap(fs * 0.75) }, tabStops: [{ type: TabStopType.RIGHT, position: right }],
          children: [new TextRun({ text: b.title, bold: true, font: bodyFont, size: half(fs * 1.02) }),
            ...(b.dates ? [new TextRun({ text: "\t" + b.dates, font: bodyFont, size: half(fs * 0.92), color: "3B434B" })] : [])],
        }));
        if (b.org || b.location)
          children.push(new Paragraph({
            keepNext: true, tabStops: [{ type: TabStopType.RIGHT, position: right }],
            children: [new TextRun({ text: b.org, italics: true, font: bodyFont, size: half(fs), color: s.theme === "modern" ? accent : "2D343B" }),
              ...(b.location ? [new TextRun({ text: "\t" + b.location, font: bodyFont, size: half(fs * 0.92), color: "5A636B" })] : [])],
          }));
        break;
      case "hr":
        children.push(new Paragraph({ spacing: { before: gap(4), after: gap(4) }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "B9C0C6", space: 1 } }, children: [] }));
        break;
    }
  }

  const level = (lvl: number, format: (typeof LevelFormat)[keyof typeof LevelFormat], text: string) => ({
    level: lvl, format, text, alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 340 + lvl * 340, hanging: 260 } }, run: { color: accent } },
  });
  const doc = new Document({
    title, creator: "3sixty CV Studio",
    styles: { default: { document: { run: { font: bodyFont, size: half(fs), color: "1D232A" }, paragraph: { spacing: { line: s.theme === "compact" ? 250 : 276 } } } } },
    numbering: {
      config: [
        { reference: "cv-bullets", levels: [level(0, LevelFormat.BULLET, "•"), level(1, LevelFormat.BULLET, "–"), level(2, LevelFormat.BULLET, "·")] },
        { reference: "cv-numbers", levels: [level(0, LevelFormat.DECIMAL, "%1."), level(1, LevelFormat.LOWER_LETTER, "%2."), level(2, LevelFormat.LOWER_ROMAN, "%3.")] },
      ],
    },
    sections: [{ properties: { page: { size: { width: A4_W, height: 16838 }, margin: { top: marginTw - 80, bottom: marginTw - 80, left: marginTw, right: marginTw } } }, children }],
  });
  return Packer.toBuffer(doc);
}
