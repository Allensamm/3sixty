import { STRONG_VERBS } from "./cv-ats";
import type { Posting } from "./job-posting";
import type { Profile } from "./types";

// CV-vs-job check, following the standard screening pipeline:
//   1. Parse   – can an applicant tracking system (ATS) read the file and find the sections?
//   2. Match   – keyword match rate against the posting's hard skills (required weighted ×2),
//                the way keyword-ranking ATS search (Greenhouse, Lever, Workday, Taleo…) ranks.
//   3. Knockout– stated requirements: years of experience, degree, certifications, languages.
//   4. Title   – does the CV carry the job title (recruiters search by title first)?
//   5. Recruiter skim – structure and evidence: summary, dated roles, quantified, action-led bullets.
// Every finding is tied to a specific word or line, and every fix says exactly what to change.

export type Step = { id: string; label: string; status: "pass" | "warn" | "fail"; score: number; summary: string; details: string[] };
export type Fix = { priority: "high" | "medium" | "low"; title: string; how: string };
export type CheckResult = {
  score: number;
  verdict: "strong" | "borderline" | "unlikely";
  verdictText: string;
  steps: Step[];
  keywords: { word: string; required: boolean; found: boolean }[];
  fixes: Fix[];
  posting: { source: "live" | "stored"; words: number };
  cv: { name: string; words: number; pages: number };
  at: number;
};

// Hard skills and tools across common fields. Multi-word entries are matched as phrases.
const LEXICON = `
javascript|typescript|react|react native|next.js|node.js|vue|angular|svelte|html|css|tailwind|sass|redux|graphql|rest api|rest apis|grpc|webpack|vite
python|django|flask|fastapi|java|spring|spring boot|kotlin|swift|objective-c|c#|.net|asp.net|c++|golang|rust|ruby|ruby on rails|rails|php|laravel|scala|elixir
sql|postgresql|postgres|mysql|sqlite|mongodb|redis|elasticsearch|cassandra|dynamodb|snowflake|bigquery|redshift|databricks|spark|hadoop|kafka|airflow|dbt|etl|data warehouse|data modeling
aws|azure|gcp|google cloud|docker|kubernetes|terraform|ansible|jenkins|ci/cd|github actions|gitlab|linux|bash|serverless|lambda|microservices|devops|sre|observability|prometheus|grafana|datadog
machine learning|deep learning|nlp|computer vision|pytorch|tensorflow|scikit-learn|pandas|numpy|llm|llms|generative ai|prompt engineering|statistics|a/b testing|experimentation|data analysis|data visualization|tableau|power bi|looker|excel|google sheets|vba
figma|sketch|adobe xd|photoshop|illustrator|indesign|after effects|premiere pro|final cut pro|davinci resolve|blender|cinema 4d|canva|ui design|ux design|user research|usability testing|wireframing|prototyping|design systems|interaction design|accessibility|wcag
product management|product strategy|roadmap|roadmapping|agile|scrum|kanban|jira|confluence|asana|trello|notion|okrs|kpis|stakeholder management|go-to-market|product analytics|amplitude|mixpanel
seo|sem|ppc|google ads|meta ads|facebook ads|google analytics|ga4|hubspot|salesforce|marketo|mailchimp|klaviyo|email marketing|content marketing|copywriting|social media|growth marketing|performance marketing|crm|lifecycle marketing|brand strategy|public relations
sales|b2b sales|saas sales|account management|business development|lead generation|cold calling|pipeline management|negotiation|customer success|customer support|zendesk|intercom|freshdesk|upselling
accounting|bookkeeping|financial modeling|financial analysis|fp&a|budgeting|forecasting|audit|tax|ifrs|gaap|quickbooks|xero|sap|oracle|netsuite|payroll|accounts payable|accounts receivable|reconciliation|treasury|risk management|compliance|aml|kyc
recruiting|talent acquisition|sourcing|hris|workday|bamboohr|employee relations|performance management|learning and development|compensation|benefits administration
project management|program management|supply chain|logistics|procurement|inventory management|vendor management|six sigma|process improvement|erp
cybersecurity|penetration testing|siem|soc|iam|network security|firewalls|incident response|iso 27001|soc 2|gdpr|hipaa
customer service|data entry|virtual assistant|calendar management|email management|transcription|translation|proofreading|copy editing|technical writing
nursing|patient care|ehr|epic|clinical research|pharmacovigilance
teaching|curriculum development|instructional design|e-learning|lms
autocad|revit|solidworks|matlab|cad|bim|civil engineering|mechanical engineering|electrical engineering`
  .split(/[|\n]/).map((s) => s.trim()).filter(Boolean);
const SYNONYM: Record<string, string> = { golang: "go", postgres: "postgresql", "rest apis": "rest api", llms: "llm", rails: "ruby on rails", "google cloud": "gcp", "facebook ads": "meta ads", ga4: "google analytics", "roadmapping": "roadmap", "kpis": "kpi" };
const CERTS = ["pmp", "prince2", "cpa", "acca", "ican", "cfa", "cima", "cissp", "cism", "ceh", "comptia", "aws certified", "azure certified", "google cloud certified", "csm", "scrum master", "safe agilist", "itil", "six sigma", "shrm", "cipd", "ccna", "ccnp", "rhce", "nebosh", "frm", "cma"];
const LANGS = ["english", "french", "german", "spanish", "portuguese", "arabic", "mandarin", "chinese", "japanese", "dutch", "italian", "korean", "yoruba", "hausa", "igbo", "swahili", "hindi", "russian", "turkish", "polish"];
const ACRONYM_STOP = new Set(["US", "USA", "UK", "EU", "EEO", "EOE", "PTO", "CV", "OK", "AND", "OR", "THE", "FAQ", "HQ", "CEO", "COO", "CFO", "CTO", "VP", "HR", "IT", "AI", "LLC", "INC", "LTD", "GMBH", "PST", "EST", "CET", "WFH", "ASAP", "NYC", "SF", "LA", "DEI", "ADA", "TBD", "ID", "PDF", "URL", "API"]);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, term: string) => new RegExp(`(^|[^a-z0-9+#])${esc(term.toLowerCase())}($|[^a-z0-9+#])`).test(text);
const norm = (t: string) => SYNONYM[t] ?? t;

const REQ_HEAD = /(requirements?|we require|require[sd]?\b|qualifications?|what you('|’)?ll (need|bring)|what we('|’)?re looking for|must[- ]haves?|you (have|bring|should have)|about you|who you are|skills|experience required|minimum|basic qualifications)/i;
const PREF_HEAD = /(nice to have|bonus|preferred|pluses?|good to have|extra credit)/i;
const OTHER_HEAD = /(responsibilit|what you('|’)?ll do|the role|technolog|tools we use|day to day|in this role)/i;
// Company blurbs, perks and legal notices: never a source of skill keywords.
const ABOUT_HEAD = /(about (us|the (company|team))|who we are|why join|benefits|perks|what we offer|compensation|salary|pay range|equal (employment )?opportunit|eeo|our values|how to apply|privacy|accommodation|fraud|scam|life at|additional information)/i;

/** Lines grouped into required / preferred / other, using the posting's own headings. */
function splitPosting(p: Posting) {
  const req: string[] = [], pref: string[] = [], other: string[] = [];
  const add = (heading: string, lines: string[]) => {
    if (ABOUT_HEAD.test(heading)) return;
    (PREF_HEAD.test(heading) ? pref : REQ_HEAD.test(heading) && !OTHER_HEAD.test(heading) ? req : other).push(...lines);
  };
  if (p.sections.length) p.sections.forEach((s) => add(s.heading, s.lines));
  let bucket = "";
  for (const raw of p.text.split("\n")) {
    const line = raw.replace(/^#+\s*|^•\s*/, "").trim();
    if (!line) continue;
    const isHeading = raw.startsWith("##") || (line.length < 60 && /:$/.test(line)) || (line.length < 45 && !/[.,;]/.test(line) && /^[A-Z]/.test(line) && (REQ_HEAD.test(line) || PREF_HEAD.test(line) || OTHER_HEAD.test(line) || ABOUT_HEAD.test(line)));
    if (isHeading) { bucket = line; continue; }
    if (!p.sections.length) add(bucket, [line]);
  }
  // Unlabelled lines after a legal/company heading were skipped by add(); keep the rest.
  return { req, pref, other, structured: req.length > 0 };
}

function extractKeywords(text: string, acronyms = true) {
  const low = text.toLowerCase();
  const out = new Map<string, number>();
  for (const term of LEXICON) {
    if (!has(low, term)) continue;
    const k = norm(term);
    out.set(k, (out.get(k) ?? 0) + (low.split(term).length - 1));
  }
  // Acronym-style tools and methods (e.g. SQL, CRM, SOC 2) not in the lexicon.
  for (const m of acronyms ? text.matchAll(/\b([A-Z][A-Z0-9&+#/]{1,6})\b/g) : []) {
    const a = m[1];
    if (ACRONYM_STOP.has(a) || /^\d/.test(a)) continue;
    const k = a.toLowerCase();
    if (![...out.keys()].some((x) => x === k)) out.set(k, (out.get(k) ?? 0) + 1);
  }
  // Drop sub-phrases of longer matched phrases ("design" inside "ui design").
  for (const k of [...out.keys()]) if ([...out.keys()].some((o) => o !== k && o.includes(" ") && o.split(" ").includes(k) && k.length < 4)) out.delete(k);
  return out;
}

const SECTION_RE: [string, RegExp][] = [
  ["Summary", /^\s*(professional\s+)?(summary|profile|about( me)?|objective|career summary|personal statement)\s*:?\s*$/im],
  ["Experience", /^\s*((professional|work|employment|relevant)\s+)?(experience|history|employment)\s*:?\s*$/im],
  ["Education", /^\s*(education|academic|qualifications|education\s*&\s*training)\s*:?\s*$/im],
  ["Skills", /^\s*((core|key|technical)\s+)?(skills|competencies|expertise|technologies|tools)(\s*&\s*\w+)?\s*:?\s*$/im],
];
const DATE_RE = /\b((jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4}\s*[-–—]\s*(\d{4}|present|current|now))\b/gi;
const VERBS = new Set(STRONG_VERBS.map((v) => v.toLowerCase().split(" ")[0]).concat("managed created developed implemented increased improved introduced mentored owned partnered planned produced ran redesigned resolved saved trained transformed coached closed authored analyzed boosted coordinated converted defined directed executed guided hired initiated integrated migrated optimized oversaw presented published recruited revamped simplified standardized supervised supported handled conducted prepared maintained organized".split(" ")));

export type CvFile = { text: string; name: string; mime: string; docx?: { tables: number; textBoxes: number; headerContact: boolean; images: number } };

export function checkCv(cv: CvFile, profile: Profile | null, posting: Posting, jobTitle: string): CheckResult {
  const cvLow = cv.text.toLowerCase();
  const words = (cv.text.match(/[A-Za-z0-9][\w'’-]*/g) || []).length;
  const pages = Math.max(1, Math.round((words / 520) * 10) / 10);
  const steps: Step[] = [], fixes: Fix[] = [];

  // ── 1. Parse ────────────────────────────────────────────────────────────
  {
    const details: string[] = [];
    let s = 100;
    const fmt = /pdf/.test(cv.mime) ? "PDF" : /word|docx/.test(cv.mime) ? "Word (.docx)" : /text/.test(cv.mime) ? "plain text" : cv.mime;
    if (words < 60 && /pdf|word|docx/.test(cv.mime)) { s -= 60; details.push(`Only ${words} words could be read: the file may be a scan or an image. ATS parsers can’t read images.`); fixes.push({ priority: "high", title: "Upload a text-based CV", how: "Export your CV from Word or Google Docs as PDF (File → Download → PDF) or upload the .docx. Don’t scan or photograph it." }); }
    else details.push(`${fmt}, ${words.toLocaleString("en-US")} words read cleanly.`);
    if (cv.docx?.tables) { s -= 15; details.push(`${cv.docx.tables} table(s) found. Many ATS read tables out of order or skip them.`); fixes.push({ priority: "medium", title: "Replace tables with plain text", how: "Move content out of tables into normal lines and bullets: one column, top to bottom." }); }
    if (cv.docx?.textBoxes) { s -= 15; details.push(`${cv.docx.textBoxes} text box(es) found: text boxes are often invisible to ATS.`); fixes.push({ priority: "medium", title: "Remove text boxes", how: "Paste the text from each text box into the main body of the document." }); }
    if (cv.docx?.headerContact) { s -= 10; details.push("Your contact details are in the page header, which some ATS ignore."); fixes.push({ priority: "medium", title: "Move contact details into the body", how: "Put your name, email, phone and LinkedIn as the first lines of the page, not in Word’s header area." }); }
    const email = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(cv.text), phone = /\+?\d[\d\s().-]{7,}\d/.test(cv.text), li = /linkedin\.com\/in\//i.test(cv.text);
    const miss = [!email && "email", !phone && "phone number", !li && "LinkedIn URL"].filter(Boolean) as string[];
    if (miss.length) { s -= miss.length * 7; details.push(`Missing contact details: ${miss.join(", ")}.`); fixes.push({ priority: miss.includes("email") ? "high" : "low", title: `Add your ${miss.join(", ")}`, how: "Put them on one line under your name, e.g. name@email.com · +234 800 000 0000 · linkedin.com/in/yourname." }); }
    else details.push("Email, phone and LinkedIn all found.");
    const found = SECTION_RE.filter(([, re]) => re.test(cv.text)).map(([n]) => n);
    const missing = SECTION_RE.map(([n]) => n).filter((n) => !found.includes(n));
    if (missing.length) { s -= missing.length * 8; details.push(`Standard headings not found: ${missing.join(", ")}. ATS use these headings to split your CV into fields.`); fixes.push({ priority: missing.includes("Experience") ? "high" : "medium", title: `Use standard section headings`, how: `Add or rename headings to exactly: ${missing.map((m) => `“${m === "Experience" ? "Work Experience" : m}”`).join(", ")}. Avoid creative titles like “My Journey”.` }); }
    else details.push("Summary, Experience, Education and Skills headings all found.");
    const dates = (cv.text.match(DATE_RE) || []).length;
    if (dates < 2) { s -= 10; details.push("Few or no employment dates found."); fixes.push({ priority: "high", title: "Date every role", how: "Give each job a start and end date as “Mon YYYY – Mon YYYY” (or “– Present”) on the same line as the job title." }); }
    steps.push({ id: "parse", label: "Can an ATS read it?", status: s >= 80 ? "pass" : s >= 55 ? "warn" : "fail", score: Math.max(0, s), summary: s >= 80 ? "Your CV parses cleanly." : "Some parts may be lost when an ATS reads your CV.", details });
  }

  // ── 2. Keywords ─────────────────────────────────────────────────────────
  const split = splitPosting(posting);
  const reqText = split.structured ? split.req.join("\n") : "";
  const relevantText = () => split.structured ? [...split.req, ...split.pref, ...split.other].join("\n") : posting.text.split(/\n#+\s*/).filter((b) => !ABOUT_HEAD.test(b.split("\n")[0])).join("\n");
  const relevant = relevantText();
  const reqKw = extractKeywords(reqText || relevant), prefKw = extractKeywords(split.pref.join("\n")), allKw = extractKeywords(relevant, false);
  const titleKw = extractKeywords(jobTitle);
  const required = new Set<string>([...reqKw.keys(), ...titleKw.keys()]);
  if (!split.structured) for (const [k, n] of allKw) if (n < 2 && !titleKw.has(k)) required.delete(k); // unstructured: repeated terms count as required
  const preferred = new Set<string>([...prefKw.keys(), ...[...allKw.keys()].filter((k) => !required.has(k))]);
  const inCv = (w: string) => has(cvLow, w) || Object.entries(SYNONYM).some(([a, b]) => b === w && has(cvLow, a));
  // "Java, Python, Rust or C++": one of the alternatives is enough, as a recruiter would read it.
  const orGroups = (split.structured ? split.req : posting.text.split("\n")).filter((l) => /\b(or|one of|any of)\b/i.test(l)).map((l) => [...extractKeywords(l).keys()]).filter((g) => g.length > 1);
  const kwList = [...[...required].map((w) => ({ word: w, required: true })), ...[...preferred].filter((w) => !required.has(w)).map((w) => ({ word: w, required: false }))]
    .slice(0, 40).map((k) => ({ ...k, found: inCv(k.word) || orGroups.some((g) => g.includes(k.word) && g.some(inCv)) }));
  {
    const reqs = kwList.filter((k) => k.required), prefs = kwList.filter((k) => !k.required);
    const weight = reqs.length * 2 + prefs.length;
    const got = reqs.filter((k) => k.found).length * 2 + prefs.filter((k) => k.found).length;
    const rate = weight ? Math.round((got / weight) * 100) : 100;
    const missReq = reqs.filter((k) => !k.found).map((k) => k.word), missPref = prefs.filter((k) => !k.found).map((k) => k.word);
    const details = [
      weight ? `${rate}% keyword match (required skills count double). Most ATS-led shortlists sit at 70–80% or higher.` : "This posting lists few specific skills, so keywords matter less here.",
      reqs.length ? `Required: ${reqs.filter((k) => k.found).length} of ${reqs.length} found.` : "",
      prefs.length ? `Nice-to-have: ${prefs.filter((k) => k.found).length} of ${prefs.length} found.` : "",
    ].filter(Boolean);
    if (missReq.length) fixes.push({ priority: "high", title: `Add missing required skills, where they’re true for you`, how: `The posting asks for: ${missReq.slice(0, 10).join(", ")}. If you have them, name each one exactly as written, in your Skills section and inside a bullet that shows you using it. Don’t add skills you don’t have: interviews test them.` });
    if (missPref.length) fixes.push({ priority: "low", title: "Cover nice-to-have skills you genuinely have", how: `Also mentioned: ${missPref.slice(0, 8).join(", ")}. Adding true ones lifts your ranking.` });
    steps.push({ id: "keywords", label: "Keyword match", status: rate >= 75 ? "pass" : rate >= 55 ? "warn" : "fail", score: rate, summary: weight ? `${rate}% of the job’s keywords appear in your CV.` : "Few specific keywords in this posting.", details });
  }

  // ── 3. Requirements (knockouts) ─────────────────────────────────────────
  {
    const details: string[] = [];
    let s = 100;
    const reqBlock = split.structured ? split.req.join("\n") : relevant;
    const yrs = [...reqBlock.matchAll(/(\d{1,2})\s*\+?\s*(?:[-–to]+\s*(\d{1,2})\s*)?(?:\+\s*)?years?/gi)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 30);
    const need = yrs.length ? Math.min(...yrs) : 0;
    const have = profile?.years ?? 0;
    if (need) {
      if (have >= need) details.push(`Asks for ${need}+ years. Your CV shows about ${have}.`);
      else {
        s -= have ? 30 : 20;
        details.push(have ? `Asks for ${need}+ years. Your CV reads as about ${have}.` : `Asks for ${need}+ years, and your CV doesn’t state your total experience.`);
        fixes.push({ priority: "high", title: "Make your years of experience explicit", how: `Open your summary with it, e.g. “${Math.max(have, need)}+ years in ${jobTitle.replace(/^(senior|sr\.?|lead|junior|jr\.?)\s+/i, "")}…” only if it’s true. Count related roles and freelance work, and date every role so the total is visible.` });
      }
    }
    const degreeAsked = /\b(bachelor'?s?|master'?s?|ph\.?d|degree|b\.?sc|m\.?sc|mba|bs\/ba|ba\/bs)\b/i.test(reqBlock);
    const degreeSoft = /or equivalent|equivalent (practical )?experience|or relevant experience/i.test(reqBlock);
    const degreeHave = /\b(bachelor|master|ph\.?d|b\.?sc|b\.?a\b|b\.?eng|b\.?tech|m\.?sc|m\.?a\b|mba|degree|hnd|ond|bsc|msc|llb)\b/i.test(cv.text);
    if (degreeAsked) {
      if (degreeHave) details.push("Degree requirement: your CV lists a qualification.");
      else if (degreeSoft) { s -= 8; details.push("Asks for a degree or equivalent experience. No degree found on your CV."); }
      else { s -= 25; details.push("Asks for a degree. No degree found on your CV."); fixes.push({ priority: "medium", title: "List your education clearly", how: "Add an Education section with the qualification name, school and year. If you have no degree, lead with certifications and years of hands-on experience." }); }
    }
    const certsAsked = CERTS.filter((c) => has(reqBlock.toLowerCase(), c));
    const certsMissing = certsAsked.filter((c) => !has(cvLow, c));
    if (certsAsked.length) {
      if (certsMissing.length) { s -= 12 * certsMissing.length; details.push(`Certifications mentioned: ${certsAsked.join(", ").toUpperCase()}. Not on your CV: ${certsMissing.join(", ").toUpperCase()}.`); fixes.push({ priority: "medium", title: "List required certifications", how: `If you hold ${certsMissing.join(", ").toUpperCase()}, add a Certifications section with the full name and year.` }); }
      else details.push(`Certifications mentioned (${certsAsked.join(", ").toUpperCase()}) are on your CV.`);
    }
    const langsAsked = LANGS.filter((l) => new RegExp(`\\b(fluent|fluency|native|proficien\\w*|business[- ]level|speak\\w*)\\b[^.\\n]{0,40}\\b${l}\\b|\\b${l}\\b[^.\\n]{0,20}\\b(fluent|fluency|native|proficien\\w*|speaker)`, "i").test(reqBlock));
    const langsMissing = langsAsked.filter((l) => !has(cvLow, l));
    if (langsMissing.length) { s -= 15; details.push(`Language asked for and not on your CV: ${langsMissing.join(", ")}.`); fixes.push({ priority: "medium", title: "Add a Languages line", how: `If you speak ${langsMissing.join(", ")}, add “Languages: ${langsMissing.map((l) => l[0].toUpperCase() + l.slice(1)).join(", ")} (level)”.` }); }
    if (!details.length) details.push("No hard requirements (years, degree, certifications, languages) were stated in the posting.");
    steps.push({ id: "requirements", label: "Must-have requirements", status: s >= 85 ? "pass" : s >= 60 ? "warn" : "fail", score: Math.max(0, s), summary: s >= 85 ? "You meet the stated requirements." : "Some stated requirements aren’t visible on your CV.", details });
  }

  // ── 4. Title alignment ──────────────────────────────────────────────────
  {
    const core = jobTitle.replace(/\(.*?\)|,.*$|\s[-–|].*$/g, "").replace(/\b(senior|sr\.?|junior|jr\.?|lead|staff|principal|ii|iii|iv)\b/gi, "").replace(/\s+/g, " ").trim().toLowerCase();
    const top = cvLow.slice(0, 600);
    const exactTop = core && top.includes(core), exactAny = core && cvLow.includes(core);
    const words = core.split(" ").filter((w) => w.length > 2);
    const partial = words.filter((w) => cvLow.includes(w)).length / Math.max(1, words.length);
    const s = exactTop ? 100 : exactAny ? 80 : partial >= 0.66 ? 60 : 25;
    if (!exactTop) fixes.push({ priority: exactAny ? "low" : "high", title: "Mirror the job title", how: `Recruiters search by title. If it’s accurate, put “${core.replace(/\b\w/g, (c) => c.toUpperCase())}” in the headline under your name, and use the same wording in your summary.` });
    steps.push({ id: "title", label: "Job title match", status: s >= 80 ? "pass" : s >= 60 ? "warn" : "fail", score: s, summary: exactTop ? "Your headline already carries this title." : exactAny ? "The title appears in your CV, but not at the top." : "Your CV doesn’t use this job title.",
      details: [`Searching for “${core}”: ${exactTop ? "found in your headline/summary" : exactAny ? "found further down" : `${Math.round(partial * 100)}% of its words found`}.`] });
  }

  // ── 5. Recruiter skim ───────────────────────────────────────────────────
  {
    const details: string[] = [];
    let s = 100;
    const bullets = cv.text.split("\n").map((l) => l.trim()).filter((l) => /^[•\-*▪◦●–]\s*/.test(l) || /^\d+\.\s/.test(l)).map((l) => l.replace(/^[•\-*▪◦●–]\s*|^\d+\.\s*/, ""));
    const quant = bullets.filter((b) => /(\d|%|\$|£|€|₦)/.test(b)).length;
    const verbs = bullets.filter((b) => VERBS.has((b.match(/^[^A-Za-z]*([A-Za-z]+)/)?.[1] || "").toLowerCase())).length;
    if (bullets.length < 4) { s -= 20; details.push("Few bullet points found: dense paragraphs are hard to skim in the 6–8 seconds a first screen takes."); fixes.push({ priority: "medium", title: "Use bullets for achievements", how: "Under each role, write 3–6 bullets, one achievement each, instead of a paragraph." }); }
    else {
      const qr = quant / bullets.length, vr = verbs / bullets.length;
      details.push(`${quant} of ${bullets.length} bullets include a number; ${verbs} start with an action verb.`);
      if (qr < 0.4) { s -= 20; fixes.push({ priority: "medium", title: "Quantify your results", how: `Only ${Math.round(qr * 100)}% of bullets show a number. Add the measurable result where you know it: %, revenue, time saved, users, team size. Formula: verb + what + result, e.g. “Cut onboarding time 30% by…”.` }); }
      if (vr < 0.6) { s -= 12; fixes.push({ priority: "low", title: "Start bullets with action verbs", how: "Begin each bullet with a strong past-tense verb (Led, Built, Reduced, Launched) instead of “Responsible for…”." }); }
    }
    if (/\bresponsible for\b|\bduties included\b/i.test(cv.text)) { s -= 6; details.push("Uses “responsible for / duties included”, which describes a job rather than results."); }
    const firstPerson = (cv.text.match(/\b(I|my|me)\b/g) || []).length;
    if (firstPerson > 3) { s -= 6; details.push(`“I/my/me” appears ${firstPerson} times. CVs are written in implied first person.`); }
    if (words > 1400 && (profile?.years ?? 0) < 15) { s -= 10; details.push(`About ${pages} pages: long for this level.`); fixes.push({ priority: "low", title: "Trim to two pages", how: "Cut older or unrelated roles to one line each and keep the last 10–15 years in detail." }); }
    else if (words < 250) { s -= 12; details.push("Very short: there isn’t enough evidence to shortlist."); }
    else details.push(`Length: about ${pages} page${pages === 1 ? "" : "s"}.`);
    steps.push({ id: "skim", label: "Recruiter skim test", status: s >= 80 ? "pass" : s >= 60 ? "warn" : "fail", score: Math.max(0, s), summary: s >= 80 ? "Clear, evidence-led and easy to skim." : "A recruiter skimming quickly may miss your impact.", details });
  }

  // ── Overall: weighted like a keyword-ranking ATS followed by a human skim ──
  const w = { keywords: 0.4, requirements: 0.2, title: 0.15, parse: 0.15, skim: 0.1 } as Record<string, number>;
  const parseOk = steps.find((x) => x.id === "parse")!.score;
  let score = Math.round(steps.reduce((a, x) => a + x.score * (w[x.id] ?? 0), 0));
  if (parseOk < 40) score = Math.min(score, 35); // an unreadable file is filtered out regardless of content
  const verdict = score >= 75 ? "strong" : score >= 60 ? "borderline" : "unlikely";
  const verdictText = verdict === "strong" ? "Likely to pass ATS screening and reach a recruiter." : verdict === "borderline" ? "Borderline: it may pass, but similar candidates with closer keyword matches would rank above you." : "Likely to be filtered out before a person reads it. Make the high-priority fixes first.";
  const order = { high: 0, medium: 1, low: 2 };
  fixes.sort((a, b) => order[a.priority] - order[b.priority]);
  return { score, verdict, verdictText, steps, keywords: kwList, fixes, posting: { source: posting.source, words: posting.text.split(/\s+/).length }, cv: { name: cv.name, words, pages }, at: Date.now() };
}
