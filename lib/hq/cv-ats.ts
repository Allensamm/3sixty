import { plain, type Block } from "./cv-doc";

// Live ATS + recruiter-quality checks for the CV Studio. Pure functions, so the same
// score shows in the editor and on the server.
export type Check = { id: string; label: string; status: "good" | "warn" | "bad"; detail: string; items?: string[]; weight: number };
export type Report = { score: number; checks: Check[]; words: number; pages: number; bullets: number; found: string[]; missing: string[] };

export const STRONG_VERBS = [
  "Achieved", "Accelerated", "Architected", "Automated", "Built", "Championed", "Consolidated", "Cut", "Delivered", "Designed", "Doubled",
  "Drove", "Eliminated", "Engineered", "Established", "Expanded", "Founded", "Generated", "Grew", "Headed", "Launched", "Led", "Modernized",
  "Negotiated", "Orchestrated", "Overhauled", "Pioneered", "Raised", "Rebuilt", "Reduced", "Restructured", "Scaled", "Secured", "Shipped",
  "Spearheaded", "Streamlined", "Tripled", "Turned around", "Unified", "Won",
];
const VERB_SET = new Set(STRONG_VERBS.map((v) => v.toLowerCase().split(" ")[0]).concat([
  "managed", "created", "developed", "implemented", "increased", "improved", "introduced", "mentored", "owned", "partnered", "planned",
  "produced", "ran", "redesigned", "resolved", "saved", "set", "sold", "trained", "transformed", "coached", "closed", "authored", "analyzed",
  "boosted", "coordinated", "converted", "defined", "directed", "earned", "executed", "guided", "hired", "influenced", "initiated", "integrated",
  "migrated", "optimized", "oversaw", "presented", "published", "recruited", "revamped", "shaped", "simplified", "standardized", "supervised",
]));
export const WEAK: [RegExp, string][] = [
  [/\bresponsible for\b/i, "responsible for"], [/\bduties (included|include)\b/i, "duties included"], [/\bhelped( to)?\b/i, "helped"],
  [/\bworked on\b/i, "worked on"], [/\bassisted( with| in)?\b/i, "assisted"], [/\bparticipated in\b/i, "participated in"],
  [/\binvolved in\b/i, "involved in"], [/\bvarious\b/i, "various"], [/\bteam player\b/i, "team player"], [/\bhard[- ]working\b/i, "hard-working"],
  [/\bdetail[- ]oriented\b/i, "detail-oriented"], [/\bresults[- ]driven\b/i, "results-driven"], [/\bgo[- ]getter\b/i, "go-getter"],
  [/\bsynergy\b/i, "synergy"], [/\bpassionate\b/i, "passionate"], [/\bthink outside the box\b/i, "think outside the box"],
  [/\bdynamic\b/i, "dynamic"], [/\bself[- ]starter\b/i, "self-starter"], [/\betc\.?/i, "etc."],
];
const METRIC = /(\d|%|\$|£|€|₦|\bx\d|\d+x\b|\bmillion\b|\bbillion\b|\bthousand\b)/i;
const PRONOUN = /\b(I|me|my|mine|myself)\b/;
const PASSIVE = /\b(was|were|been|being|is|are)\s+(\w+ed|built|done|led|made|run|given|taken|shown|written|chosen)\b/i;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const has = (text: string, kw: string) => {
  const k = kw.trim().toLowerCase();
  if (!k) return false;
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`, "i").test(text);
};

export function analyze(blocks: Block[], keywords: string[], fontSize = 10.5): Report {
  const checks: Check[] = [];
  const header = blocks.find((b) => b.k === "header");
  const all = blocks
    .map((b) => (b.k === "header" ? [b.name, b.headline, ...b.contacts].join(" ") : b.k === "entry" ? `${b.title} ${b.org} ${b.location} ${b.dates}` : b.k === "hr" ? "" : plain(b.runs)))
    .join("\n");
  const words = (all.match(/[A-Za-z0-9][\w'’-]*/g) || []).length;
  const perPage = Math.round(560 * Math.pow(10.5 / fontSize, 2));
  const pages = Math.max(1, Math.round((words / perPage) * 10) / 10);
  const bullets = blocks.filter((b): b is Extract<Block, { k: "li" }> => b.k === "li").map((b) => plain(b.runs).trim()).filter(Boolean);
  const sections = blocks.filter((b) => b.k === "h" && b.level === 2).map((b) => (b.k === "h" ? plain(b.runs).toLowerCase() : ""));

  // Contact details
  const contactText = header ? header.contacts.join(" ") : all.slice(0, 600);
  const email = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(contactText), phone = /\+?\d[\d\s()-]{7,}/.test(contactText), li = /linkedin\.com\/in\//i.test(contactText);
  const missingC = [!email && "email", !phone && "phone", !li && "LinkedIn URL"].filter(Boolean) as string[];
  checks.push({ id: "contact", label: "Contact details", weight: 8, status: missingC.length === 0 ? "good" : missingC.length === 1 ? "warn" : "bad",
    detail: missingC.length ? `Missing: ${missingC.join(", ")}.` : "Email, phone and LinkedIn are all in the header.", items: missingC });
  if (!header?.name) checks.push({ id: "name", label: "Name header", weight: 6, status: "bad", detail: "Add a CV header block with the candidate's name.", items: [] });

  // Sections
  const want: [string, RegExp][] = [["Summary", /summary|profile|about/], ["Experience", /experience|employment|career|history/], ["Education", /education|qualification|academic/], ["Skills", /skill|competenc|expertise|technolog/]];
  const missingS = want.filter(([, re]) => !sections.some((s) => re.test(s))).map(([n]) => n);
  checks.push({ id: "sections", label: "Standard sections", weight: 10, status: missingS.length === 0 ? "good" : missingS.length === 1 ? "warn" : "bad",
    detail: missingS.length ? `ATS parsers look for these headings. Missing: ${missingS.join(", ")}.` : "Summary, Experience, Education and Skills are all present.", items: missingS });

  // Keywords
  const kws = [...new Set(keywords.map((k) => k.trim()).filter((k) => k.length > 1))].slice(0, 60);
  const found = kws.filter((k) => has(all, k)), missing = kws.filter((k) => !has(all, k));
  const cov = kws.length ? found.length / kws.length : 1;
  checks.push({ id: "keywords", label: "Target keywords", weight: 20, status: !kws.length ? "warn" : cov >= 0.75 ? "good" : cov >= 0.5 ? "warn" : "bad",
    detail: kws.length ? `${found.length} of ${kws.length} target keywords appear (${Math.round(cov * 100)}%).` : "Add target keywords to measure ATS match.", items: missing });

  // Quantified impact
  const quant = bullets.filter((b) => METRIC.test(b));
  const qr = bullets.length ? quant.length / bullets.length : 0;
  checks.push({ id: "metrics", label: "Quantified impact", weight: 16, status: qr >= 0.6 ? "good" : qr >= 0.35 ? "warn" : "bad",
    detail: bullets.length ? `${quant.length} of ${bullets.length} bullets carry a number. Aim for 60%+.` : "No bullet points yet.",
    items: bullets.filter((b) => !METRIC.test(b)).slice(0, 12) });

  // Action verbs
  const firstWord = (b: string) => (b.match(/^[^A-Za-z]*([A-Za-z]+)/)?.[1] || "").toLowerCase();
  const strong = bullets.filter((b) => VERB_SET.has(firstWord(b)));
  const vr = bullets.length ? strong.length / bullets.length : 0;
  checks.push({ id: "verbs", label: "Strong opening verbs", weight: 12, status: vr >= 0.75 ? "good" : vr >= 0.5 ? "warn" : "bad",
    detail: bullets.length ? `${strong.length} of ${bullets.length} bullets open with an action verb.` : "No bullet points yet.",
    items: bullets.filter((b) => !VERB_SET.has(firstWord(b))).slice(0, 12) });

  // Repeated openers
  const counts = new Map<string, number>();
  bullets.forEach((b) => { const w = firstWord(b); if (w) counts.set(w, (counts.get(w) || 0) + 1); });
  const repeated = [...counts].filter(([, n]) => n >= 3).map(([w, n]) => `${w[0].toUpperCase() + w.slice(1)} ×${n}`);
  checks.push({ id: "repeat", label: "Verb variety", weight: 5, status: repeated.length ? "warn" : "good",
    detail: repeated.length ? "Some bullets start with the same verb. Vary them." : "Opening verbs are varied.", items: repeated });

  // Weak language
  const weakHits = new Set<string>();
  for (const [re, label] of WEAK) if (re.test(all)) weakHits.add(label);
  checks.push({ id: "weak", label: "Weak or cliché phrases", weight: 9, status: weakHits.size === 0 ? "good" : weakHits.size <= 2 ? "warn" : "bad",
    detail: weakHits.size ? "Replace these with what was actually achieved." : "No filler phrases found.", items: [...weakHits] });

  // Pronouns & passive voice
  const pro = bullets.filter((b) => PRONOUN.test(b));
  const pas = bullets.filter((b) => PASSIVE.test(b));
  checks.push({ id: "voice", label: "Voice", weight: 6, status: pro.length + pas.length === 0 ? "good" : pro.length + pas.length <= 2 ? "warn" : "bad",
    detail: pro.length + pas.length ? `${pro.length} bullet(s) use "I/my", ${pas.length} read as passive.` : "Implied first person, active voice throughout.",
    items: [...pro, ...pas].slice(0, 8) });

  // Bullet length
  const long = bullets.filter((b) => b.split(/\s+/).length > 32), short = bullets.filter((b) => b.split(/\s+/).length < 6);
  checks.push({ id: "length-bullets", label: "Bullet length", weight: 6, status: long.length + short.length === 0 ? "good" : long.length > 3 ? "bad" : "warn",
    detail: long.length + short.length ? `${long.length} too long (over ~2 lines), ${short.length} too thin.` : "Bullets are one to two lines.", items: [...long, ...short].slice(0, 8) });

  // Dates on roles
  const entries = blocks.filter((b): b is Extract<Block, { k: "entry" }> => b.k === "entry");
  const undated = entries.filter((e) => !/\d{4}|present|current/i.test(e.dates)).map((e) => e.title || e.org || "Untitled role");
  if (entries.length)
    checks.push({ id: "dates", label: "Dates on every role", weight: 6, status: undated.length ? "bad" : "good",
      detail: undated.length ? "Every role needs month/year dates for ATS timelines." : `All ${entries.length} roles are dated.`, items: undated });

  // Overall length
  const lenOk = pages <= 2.2, lenWarn = pages <= 3;
  checks.push({ id: "length", label: "Length", weight: 6, status: words < 250 ? "warn" : lenOk ? "good" : lenWarn ? "warn" : "bad",
    detail: `${words.toLocaleString("en-US")} words, about ${pages} page${pages === 1 ? "" : "s"}.${words < 250 ? " Too thin for most roles." : !lenOk ? " Trim to two pages unless it's an executive or academic CV." : ""}` });

  // Formatting hazards
  const emoji = EMOJI.test(all);
  checks.push({ id: "format", label: "ATS-safe formatting", weight: 4, status: emoji ? "warn" : "good",
    detail: emoji ? "Remove emoji and decorative symbols: some parsers drop the whole line." : "Single column, real text, standard headings. No tables or images." });

  const total = checks.reduce((a, c) => a + c.weight, 0);
  const got = checks.reduce((a, c) => a + c.weight * (c.status === "good" ? 1 : c.status === "warn" ? 0.55 : 0.1), 0);
  return { score: Math.round((got / total) * 100), checks, words, pages, bullets: bullets.length, found, missing };
}
