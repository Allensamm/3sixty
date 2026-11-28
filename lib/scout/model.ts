import { publishedContact } from "./contact";
export type RawJob = {
  id: string | number;
  title: string;
  company?: string;
  location?: string;
  country?: string;
  detail?: string;
  tags?: string[];
  url: string;
  apply?: string;
  contactEmail?: string;
  contactPhone?: string;
  rate?: string;
  kind?: string;
  posted?: number | string;
  expires?: number | string;
};
export type Job = {
  id: string;
  source: string;
  title: string;
  company: string;
  location: string;
  regions: string;
  detail: string;
  tags: string;
  url: string;
  apply: string;
  contact?: string | null;
  rate: string;
  kind: string;
  posted: number;
  expires: number;
  score: number;
  fingerprint: string;
  saved?: number;
  copies?: number;
  seen?: number;
};
const rules: [string, RegExp][] = [
  ["Squarespace", /\bsquare\s?space\b/i],
  ["Webflow", /\bwebflow\b/i],
  ["WordPress", /\bword\s?press\b|woocommerce|elementor/i],
  ["Shopify", /\bshopify\b/i],
  ["Wix", /\bwix\b/i],
  ["Framer", /\bframer\b/i],
  [
    "AI websites",
    /\bAI[- ](?:powered |generated |assisted )?(?:web|site|landing page)|(?:web(?:site)?|landing page) (?:build\w* |design\w* )?(?:with|using) AI\b|\b(?:lovable(?:\.dev)?|bolt\.new|v0\.(?:dev|app)|framer ai|wix (?:ai|adi)|squarespace blueprint|replit agent)\b|\b(?:web(?:site| app)?|landing page|site builder)\b.{0,38}\b(?:AI[- ](?:powered|generated|built|assisted)|generative AI|vibe[- ]cod\w*)\b|\b(?:generate|build|design)\w*.{0,12}(?:websites?|landing pages?).{0,16}(?:with|using) (?:an? )?AI\b/i,
  ],
  ["Redesign", /\bre[- ]?design\w*|website relaunch|webseite.{0,14}relaunch/i],
  [
    "Website help",
    /(?:website|webseite|web site|webbplats|site)\s+(?:help|fix|maintenan|repair|support|update|pflege)|fix.{0,14}(?:website|wordpress)/i,
  ],
  [
    "Web design",
    /web\s?(?:site |page )?design|webbdesign|webseitengestaltung|design.{0,16}(?:website|web page|landing page)|conception (?:de )?site/i,
  ],
  [
    "Web development",
    /\bweb(?:site|page|b|seite)?\s?develop|webentwicklung|webbutveck|développeur web|desarrollador web|front[- ]?end|full[- ]?stack/i,
  ],
  ["Landing pages", /landing[- ]page/i],
  [
    "E-commerce",
    /e[- ]?commerce|online[- ]?(?:store|shop)|prestashop|magento/i,
  ],
  [
    "UX/UI design",
    /\b(?:UX|UI)[ /&-]*(?:(?:UX|UI)[ /&-]*)?(?:design|engineer)|product designer|interaction design|user (?:interface|experience) design/i,
  ],
  [
    "Websites",
    /\b(?:websites?|webseiten?|webbplats|websites?bouw|webauftritt)\b/i,
  ],
  [
    "Digital design",
    /digital design|visual designer|graphic design|brand design|grafikdesign/i,
  ],
];
const europe =
  /\beurope(?:an)?\b|\beu\b|austria|belgium|bulgaria|croatia|cyprus|czech|denmark|estonia|finland|france|greece|hungary|ireland|italy|latvia|lithuania|luxembourg|malta|netherlands|poland|portugal|romania|slovakia|slovenia|spain|sweden|sverige|norway|switzerland|iceland|ukraine|serbia|albania|andorra|belarus|bosnia|kosovo|liechtenstein|moldova|monaco|montenegro|north macedonia|san marino|turkey|vatican/i;
function regions(place: string) {
  const result = [];
  if (
    /\bunited states\b|\bu\.?s\.?a?\b|new york|san francisco|seattle|los angeles|chicago|boston|austin,? tx|california/i.test(
      place,
    )
  )
    result.push("US");
  if (
    /\bunited kingdom\b|\bu\.?k\.?\b|england|scotland|wales|northern ireland|great britain|\blondon\b|manchester|edinburgh/i.test(
      place,
    )
  )
    result.push("UK");
  if (
    /germany|deutschland|\bberlin\b|\bmünchen\b|\bmunich\b|hamburg|frankfurt|köln|düsseldorf|stuttgart|leipzig|dresden|hannover|nürnberg|dortmund|bremen/i.test(
      place,
    )
  )
    result.push("DE");
  if (europe.test(place) || result.includes("DE") || result.includes("UK"))
    result.push("EU");
  if (/worldwide|anywhere|global|world wide/i.test(place))
    result.push("Global");
  return "|" + result.join("|") + "|";
}
export function clean(value: unknown): string {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(
      /&(?:nbsp|amp|quot|apos|lt|gt|#39|#x27|#8217|#8211|#8212);/gi,
      (m) =>
        ({
          "&nbsp;": " ",
          "&amp;": "&",
          "&quot;": '"',
          "&apos;": "'",
          "&lt;": "<",
          "&gt;": ">",
          "&#39;": "'",
          "&#x27;": "'",
          "&#8217;": "’",
          "&#8211;": "–",
          "&#8212;": "—",
        })[m.toLowerCase()] ?? " ",
    )
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Math.min(Number(n), 1114111)),
    )
    .replace(/\s+/g, " ")
    .trim();
}
function stamp(value: unknown) {
  if (!value) return 0;
  const n = Number(value);
  return Number.isFinite(n)
    ? n < 1e11
      ? n * 1000
      : n
    : Date.parse(String(value)) || 0;
}
function safeLink(value: unknown) {
  try {
    const u = new URL(String(value));
    return u.protocol === "https:" || u.protocol === "http:"
      ? String(value)
      : "";
  } catch {
    return "";
  }
}
export function match(source: string, raw: RawJob, now: number): Job | null {
  const title = clean(raw.title),
    detail = clean(clean(raw.detail)),
    skills = clean(raw.tags?.join(" ")),
    url = safeLink(raw.url);
  const expires = stamp(raw.expires);
  if (!raw.id || !title || !url || (expires > 0 && expires < now)) return null;
  const tags: string[] = [];
  let score = 0;
  for (const [tag, re] of rules) {
    const inTitle = re.test(title),
      inSkills = re.test(skills),
      inDetail =
        (source !== "squarespace" || tag !== "Squarespace") &&
        re.test(
          source === "squarespace"
            ? detail.split(/about squarespace/i)[0]
            : detail,
        );
    if (!inTitle && !inSkills && !inDetail) continue;
    if (tag === "Websites" && !inTitle && !inSkills) continue;
    if (
      tag === "Redesign" &&
      !inTitle &&
      !/web|landing|UX|UI|site/i.test(
        title + " " + skills + " " + detail.slice(0, 350),
      )
    )
      continue;
    tags.push(tag);
    score = Math.max(
      score,
      (inTitle
        ? 73
        : inSkills
          ? 60
          : [
                "Squarespace",
                "Webflow",
                "WordPress",
                "Shopify",
                "Wix",
                "Framer",
                "AI websites",
                "Website help",
              ].includes(tag)
            ? 52
            : 40) +
        ([
          "Squarespace",
          "AI websites",
          "Website help",
          "Redesign",
          "Web design",
        ].includes(tag)
          ? 12
          : 0),
    );
  }
  if (!tags.length || score < 50) return null;
  const company = clean(raw.company),
    location = clean(raw.location);
  const fingerprint = company
    ? [company, title, location]
        .map((v) =>
          v
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim(),
        )
        .join("|")
    : source + ":" + raw.id;
  return {
    id: source + ":" + raw.id,
    source,
    title,
    company,
    location,
    regions: regions(location + " " + (raw.country ?? "")),
    detail: detail.slice(0, 3500),
    tags: tags.join("|"),
    url,
    apply: safeLink(raw.apply) || url,
    contact: publishedContact(
      source,
      detail,
      raw.contactEmail,
      raw.contactPhone,
    ),
    rate: clean(raw.rate),
    kind: clean(raw.kind),
    posted: stamp(raw.posted),
    expires,
    score: Math.min(99, score + Math.min(14, (tags.length - 1) * 3)),
    fingerprint,
  };
}
