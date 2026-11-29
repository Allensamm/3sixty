import { Document, Font, Link, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Block, CvSettings, Run } from "./cv-doc";

// Real-text PDF (selectable, ATS-readable) built from the normalized CV blocks.
// Uses the PDF standard fonts, so characters outside Windows-1252 are mapped or
// simplified (e.g. "Ọlá" → "Olá", "→" → "->").
const WIN = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const MAP: Record<string, string> = { "→": "->", "←": "<-", "★": "*", "✓": "v", "✔": "v", "·": "·", " ": " ", " ": " ", " ": " ", "−": "-", "‐": "-", "‑": "-", "⁃": "-", "▪": "•", "◦": "•", "●": "•" };
export function pdfSafe(s: string) {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "\n" || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN.has(ch)) out += ch;
    else if (MAP[ch] !== undefined) out += MAP[ch];
    else {
      const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
      const bc = base.codePointAt(0) ?? 0;
      if (base && ((bc >= 0x20 && bc <= 0x7e) || (bc >= 0xa0 && bc <= 0xff))) out += base;
    }
  }
  return out;
}

const MARGIN = { narrow: 30, normal: 42, wide: 56 } as const;
// Never split words with hyphens: recruiters and ATS parsers both read "sav-ings" badly.
Font.registerHyphenationCallback((word) => [word]);

function look(s: CvSettings) {
  const serif = s.theme === "executive" || s.theme === "classic";
  const fs = s.fontSize;
  const head = serif ? "Times-Roman" : "Helvetica";
  const body = s.theme === "classic" ? "Times-Roman" : s.theme === "executive" ? "Helvetica" : "Helvetica";
  const centered = s.theme === "executive" || s.theme === "classic";
  const tight = s.theme === "compact";
  return StyleSheet.create({
    page: { paddingVertical: MARGIN[s.margins], paddingHorizontal: MARGIN[s.margins] + 4, fontFamily: body, fontSize: fs, color: "#1d232a", lineHeight: tight ? 1.25 : 1.38 },
    name: { fontFamily: head, fontWeight: "bold", fontSize: fs * (tight ? 1.9 : 2.35), color: s.theme === "modern" ? s.accent : "#111", textAlign: centered ? "center" : "left", letterSpacing: s.theme === "classic" ? 1.5 : 0.2, lineHeight: 1.1 },
    headline: { fontSize: fs * 1.12, color: s.accent, textAlign: centered ? "center" : "left", marginTop: 4, lineHeight: 1.25 },
    contacts: { fontSize: fs * 0.9, color: "#4a525a", textAlign: centered ? "center" : "left", marginTop: 5, lineHeight: 1.3 },
    headerRule: { borderBottomWidth: s.theme === "modern" ? 2 : 0.8, borderBottomColor: s.accent, marginTop: tight ? 6 : 9, marginBottom: 2 },
    h1: { fontFamily: head, fontWeight: "bold", lineHeight: 1.2, fontSize: fs * 1.55, marginTop: fs * 0.9, marginBottom: 2 },
    h2: {
      fontFamily: head, fontWeight: "bold", lineHeight: 1.2, fontSize: fs * (s.theme === "classic" ? 1.05 : 1.08), color: s.theme === "classic" ? "#111" : s.accent,
      letterSpacing: s.theme === "modern" ? 1.4 : 1, textTransform: "uppercase", marginTop: fs * (tight ? 0.8 : 1.15), marginBottom: fs * 0.35, paddingBottom: 2,
      borderBottomWidth: s.theme === "modern" ? 0 : 0.7, borderBottomColor: s.theme === "classic" ? "#333" : s.accent,
      textAlign: s.theme === "classic" ? "center" : "left",
    },
    h3: { fontWeight: "bold", fontSize: fs * 1.03, marginTop: fs * 0.55, marginBottom: 1 },
    p: { marginTop: fs * (tight ? 0.15 : 0.28) },
    entry: { marginTop: fs * (tight ? 0.5 : 0.75) },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
    title: { fontWeight: "bold", fontSize: fs * 1.02, flexShrink: 1, lineHeight: 1.25 },
    dates: { fontSize: fs * 0.92, color: "#3b434b", marginLeft: 12 },
    org: { fontStyle: "italic", color: s.theme === "modern" ? s.accent : "#2d343b", flexShrink: 1 },
    loc: { fontSize: fs * 0.92, color: "#5a636b", marginLeft: 12 },
    li: { flexDirection: "row", marginTop: fs * (tight ? 0.08 : 0.16) },
    bullet: { width: fs * 1.05, color: s.accent },
    liText: { flex: 1 },
    hr: { borderBottomWidth: 0.6, borderBottomColor: "#b9c0c6", marginVertical: fs * 0.6 },
    link: { color: "#1d232a", textDecoration: "none" },
  });
}

function RunText({ r }: { r: Run }) {
  const style = {
    fontWeight: r.b ? ("bold" as const) : undefined,
    fontStyle: r.i ? ("italic" as const) : undefined,
    textDecoration: r.u ? ("underline" as const) : r.s ? ("line-through" as const) : undefined,
    color: r.color,
    backgroundColor: r.hl,
  };
  const t = pdfSafe(r.t);
  return r.href ? <Link src={r.href} style={{ ...style, color: r.color ?? "#1d232a", textDecoration: r.u ? "underline" : "none" }}>{t}</Link> : <Text style={style}>{t}</Text>;
}
const Runs = ({ runs }: { runs: Run[] }) => <>{runs.map((r, i) => <RunText key={i} r={r} />)}</>;

const contactHref = (c: string) =>
  /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c) ? "mailto:" + c
    : /^(https?:\/\/|www\.|linkedin\.com|github\.com)/i.test(c) ? (c.startsWith("http") ? c : "https://" + c) : null;

export function CvPdf({ blocks, settings, title }: { blocks: Block[]; settings: CvSettings; title: string }) {
  const st = look(settings);
  return (
    <Document title={pdfSafe(title)} author="3sixty" creator="3sixty CV Studio" producer="3sixty">
      <Page size="A4" style={st.page}>
        {blocks.map((b, i) => {
          switch (b.k) {
            case "header":
              return (
                <View key={i} wrap={false}>
                  {b.name ? <Text style={st.name}>{pdfSafe(b.name)}</Text> : null}
                  {b.headline ? <Text style={st.headline}>{pdfSafe(b.headline)}</Text> : null}
                  {b.contacts.length ? (
                    <Text style={st.contacts}>
                      {b.contacts.map((c, j) => {
                        const href = contactHref(c);
                        return (
                          <Text key={j}>
                            {j ? "   ·   " : ""}
                            {href ? <Link src={href} style={st.link}>{pdfSafe(c)}</Link> : pdfSafe(c)}
                          </Text>
                        );
                      })}
                    </Text>
                  ) : null}
                  <View style={st.headerRule} />
                </View>
              );
            case "h":
              return <Text key={i} style={[b.level === 1 ? st.h1 : b.level === 2 ? st.h2 : st.h3, b.level !== 2 ? { textAlign: b.align } : {}]} minPresenceAhead={40}><Runs runs={b.runs} /></Text>;
            case "p":
              return b.runs.length ? <Text key={i} style={[st.p, { textAlign: b.align }]}><Runs runs={b.runs} /></Text> : <View key={i} style={{ height: settings.fontSize * 0.6 }} />;
            case "li":
              return (
                <View key={i} style={[st.li, { paddingLeft: b.depth * settings.fontSize * 1.2 }]} wrap={false}>
                  <Text style={st.bullet}>{b.ordered ? `${b.n}.` : b.depth ? "–" : "•"}</Text>
                  <Text style={st.liText}><Runs runs={b.runs} /></Text>
                </View>
              );
            case "entry":
              return (
                <View key={i} style={st.entry} wrap={false} minPresenceAhead={30}>
                  <View style={st.row}>
                    <Text style={st.title}>{pdfSafe(b.title)}</Text>
                    {b.dates ? <Text style={st.dates}>{pdfSafe(b.dates)}</Text> : null}
                  </View>
                  {b.org || b.location ? (
                    <View style={st.row}>
                      <Text style={st.org}>{pdfSafe(b.org)}</Text>
                      {b.location ? <Text style={st.loc}>{pdfSafe(b.location)}</Text> : null}
                    </View>
                  ) : null}
                </View>
              );
            case "hr":
              return <View key={i} style={st.hr} />;
          }
        })}
      </Page>
    </Document>
  );
}

export const cvPdf = (blocks: Block[], settings: CvSettings, title: string) => renderToBuffer(<CvPdf blocks={blocks} settings={settings} title={title} />);
