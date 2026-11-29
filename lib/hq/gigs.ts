import type { Database } from "@/db/postgres";

// Gig Desk search: freelance, contract and part-time work posted in the last few
// hours, pulled live from official public APIs and feeds in parallel. Each source
// has its own short timeout, so one slow site never holds up the rest.
export type Gig = {
  id: string;
  source: string;
  title: string;
  text: string;
  url: string;
  posted: number;
  budget: string;
  who: string;
  tags: string[];
  score: number;
};
export type GigSearch = { gigs: Gig[]; sources: { name: string; ok: boolean; count: number; ms: number }[]; hours: number; terms: string[]; related: string[]; took: number; cached: boolean };

const UA = "3sixty-gigs/1.0 (+https://github.com/Allensamm/3sixty)";
const HOUR = 3_600_000;
const STOP = new Set("a an and or the for to of in on with at by from is are be as we our you your i me my looking need needed hiring hire job jobs work remote freelance freelancer contract gig gigs help someone anyone".split(" "));

const strip = (html: string) =>
  html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&#x2F;/g, "/")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

async function getJSON<T>(url: string, ms = 9000): Promise<T> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(ms), cache: "no-store" });
  if (!r.ok) throw new Error(`${r.status}`);
  return (await r.json()) as T;
}

/** Search phrases from free text: keep quoted phrases, split the rest on commas. */
export function termsFrom(q: string) {
  const out: string[] = [];
  const quoted = [...q.matchAll(/"([^"]{2,60})"/g)].map((m) => m[1].trim());
  out.push(...quoted);
  q.replace(/"[^"]*"/g, " ").split(/[,;\n|]+/).map((s) => s.trim()).filter((s) => s.length > 1).forEach((s) => out.push(s));
  return [...new Set(out.map((t) => t.toLowerCase()))].slice(0, 8);
}
const words = (t: string) => t.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 1 && !STOP.has(w));

/** Crude English stemmer: "assistance", "assistant", "assisting" → "assist". Good enough for matching. */
export function stem(w: string) {
  let x = w.toLowerCase().replace(/[^a-z0-9+#]/g, "");
  if (x.length <= 4) return x;
  for (const suf of ["ances", "ance", "ants", "ant", "ings", "ing", "ers", "er", "ors", "or", "ions", "ion", "ists", "ist", "ed", "es", "s"])
    if (x.endsWith(suf) && x.length - suf.length >= 4) { x = x.slice(0, -suf.length); break; }
  return x;
}
const stems = (t: string) => words(t).map(stem);

// Related searches for common kinds of freelance work, so "VA" also finds the admin,
// inbox and scheduling gigs a VA does. Matched on stems, so plurals and -ing forms count.
const FAMILIES: string[][] = [
  ["virtual assistant", "va", "virtual assistance", "personal assistant", "executive assistant", "administrative support", "data entry", "email handling", "customer service", "admin support", "calendar management", "appointment setting", "web search", "inbox management", "online assistant"],
  ["graphic design", "logo design", "graphic designer", "brand identity", "logo", "canva", "flyer design", "illustrator", "banner design"],
  ["wordpress", "website", "web developer", "web development", "elementor", "landing page", "wix", "webflow", "squarespace"],
  ["shopify", "ecommerce", "e-commerce", "online store", "woocommerce", "product listing", "amazon listing"],
  ["video editing", "video editor", "youtube editing", "premiere pro", "reels", "short form video", "after effects", "capcut"],
  ["copywriting", "copywriter", "content writing", "content writer", "blog writing", "article writing", "ghostwriting", "seo writing"],
  ["social media", "social media manager", "social media marketing", "instagram", "tiktok", "community manager", "content creator"],
  ["translation", "translator", "localization", "transcription", "subtitles", "proofreading"],
  ["customer support", "customer service", "chat support", "call center", "help desk", "live chat", "support agent"],
  ["bookkeeping", "bookkeeper", "quickbooks", "accounting", "xero", "invoicing", "payroll"],
  ["seo", "search engine optimization", "keyword research", "backlinks", "link building", "google ranking"],
  ["ui/ux", "ux design", "ui design", "figma", "app design", "web design", "product design"],
  ["react", "next.js", "frontend developer", "front end", "javascript", "typescript", "vue"],
  ["python", "automation", "web scraping", "scraper", "data analysis", "script", "bot"],
  ["mobile app", "flutter", "react native", "ios app", "android app", "app developer"],
  ["lead generation", "cold calling", "appointment setter", "sales", "b2b leads", "telemarketing"],
  ["data entry", "excel", "spreadsheet", "pdf conversion", "typing", "copy paste"],
  ["voice over", "voiceover", "voice actor", "narration", "podcast editing"],
];
const famKey = (t: string) => stems(t).join(" ");
const FAMILY_INDEX = new Map<string, number>();
FAMILIES.forEach((f, i) => f.forEach((t) => FAMILY_INDEX.set(famKey(t), i)));
/** Related search terms for what the user typed (never more than 8). */
export function related(terms: string[]) {
  const out = new Set<string>();
  for (const t of terms) {
    const i = FAMILY_INDEX.get(famKey(t));
    if (i !== undefined) FAMILIES[i].forEach((x) => out.add(x));
  }
  terms.forEach((t) => out.delete(t));
  // Skip near-duplicates of what was typed ("virtual assistance" vs "virtual assistant").
  const typed = new Set(terms.map(famKey));
  return [...out].filter((x) => !typed.has(famKey(x)) && x.length > 2).slice(0, 10);
}

function scoreGig(g: Omit<Gig, "score">, terms: string[], extra: string[], now: number, hours: number) {
  // Category labels (e.g. Freelancer's "Virtual Assistant", "Data Entry") are as reliable as the title.
  const head = g.title + " | " + g.tags.join(" | ");
  const titleStems = new Set(stems(head)), bodyStems = new Set(stems(g.text));
  const title = head.toLowerCase(), body = g.text.toLowerCase();
  let s = 0, hit = false;
  const has = (txt: string, set: Set<string>, t: string, ts: string[]) => (t.length <= 3 ? new RegExp(`\\b${t}\\b`, "i").test(txt) : txt.includes(t) || ts.every((x) => set.has(x)));
  // What the user typed counts in the title or the description. Related work only
  // qualifies a gig when it's in the title: descriptions mention too much in passing.
  for (const t of terms) {
    const ts = stems(t);
    if (!ts.length) continue;
    if (has(title, titleStems, t, ts)) { s += 40; hit = true; }
    else if (has(body, bodyStems, t, ts)) { s += 22; hit = true; }
    else s += ts.filter((x) => titleStems.has(x)).length * 5 + ts.filter((x) => bodyStems.has(x)).length * 2;
  }
  let rel = 0;
  for (const t of extra) {
    const ts = stems(t);
    if (!ts.length) continue;
    if (has(title, titleStems, t, ts)) { rel = Math.max(rel, 30); hit = true; }
    else if (has(body, bodyStems, t, ts)) rel = Math.max(rel, rel ? rel + 3 : 6);
  }
  s += rel;
  if (!hit) return 0;
  const age = (now - g.posted) / (hours * HOUR);
  return Math.round(Math.min(60, s) + 40 * Math.max(0, 1 - age));
}

// ── Sources ──────────────────────────────────────────────────────────────────

type Src = (terms: string[], since: number) => Promise<Omit<Gig, "score">[]>;

// Freelancer's ~3,500 skill categories ("Virtual Assistant", "Data Entry"…), loaded once per server.
let flCats: { at: number; byStem: Map<string, number> } | null = null;
async function freelancerCategories() {
  if (flCats && Date.now() - flCats.at < 24 * HOUR) return flCats.byStem;
  const d = await getJSON<{ result: { id: number; name: string }[] }>("https://www.freelancer.com/api/projects/0.1/jobs/", 9000);
  flCats = { at: Date.now(), byStem: new Map(d.result.map((j) => [stems(j.name).join(" "), j.id])) };
  return flCats.byStem;
}

const freelancer: Src = async (terms, since) => {
  const qs = terms.slice(0, 9);
  // Everything posted in matching categories, not just keyword hits.
  const cats = await freelancerCategories().catch(() => new Map<string, number>());
  const ids = [...new Set(terms.map((t) => cats.get(stems(t).join(" "))).filter((x): x is number => !!x))].slice(0, 12);
  const urls = qs.map((q) => `https://www.freelancer.com/api/projects/0.1/projects/active/?query=${encodeURIComponent(q)}&limit=100&sort_field=time_submitted&full_description=true&job_details=true`);
  if (ids.length) urls.push(`https://www.freelancer.com/api/projects/0.1/projects/active/?${ids.map((i) => "jobs%5B%5D=" + i).join("&")}&limit=100&sort_field=time_submitted&full_description=true&job_details=true`);
  const runs = await Promise.allSettled(urls.map((u) =>
    getJSON<{ result: { projects: { id: number; title: string; seo_url: string; preview_description?: string; description?: string; time_submitted: number; type: string; budget?: { minimum?: number; maximum?: number | null }; currency?: { sign?: string; code?: string }; jobs?: { name: string }[]; bid_stats?: { bid_count?: number } }[] } }>(
      u),
  ));
  const out: Omit<Gig, "score">[] = [];
  for (const r of runs) {
    if (r.status !== "fulfilled") continue;
    for (const p of r.value.result?.projects ?? []) {
      const posted = p.time_submitted * 1000;
      if (posted < since) continue;
      const cur = p.currency?.sign ?? "$", lo = p.budget?.minimum, hi = p.budget?.maximum;
      const budget = lo ? `${cur}${Math.round(lo)}${hi ? `–${cur}${Math.round(hi)}` : "+"}${p.type === "hourly" ? "/hr" : ""} ${p.currency?.code ?? ""}`.trim() : "";
      out.push({
        id: "fl:" + p.id, source: "Freelancer", title: p.title, text: clip(strip(p.description || p.preview_description || ""), 900),
        url: `https://www.freelancer.com/projects/${p.seo_url}`, posted, budget, who: p.bid_stats?.bid_count != null ? `${p.bid_stats.bid_count} bids so far` : "",
        tags: (p.jobs ?? []).map((j) => j.name).slice(0, 6),
      });
    }
  }
  return out;
};

const hackerNews: Src = async (terms, since) => {
  const q = terms.slice(0, 3);
  const runs = await Promise.allSettled(q.map((t) =>
    getJSON<{ hits: { objectID: string; title?: string; story_title?: string; comment_text?: string; story_text?: string; author: string; created_at_i: number }[] }>(
      `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(t)}&tags=(story,comment)&numericFilters=created_at_i%3E${Math.floor(since / 1000)}&hitsPerPage=60`),
  ));
  const out: Omit<Gig, "score">[] = [];
  for (const r of runs) {
    if (r.status !== "fulfilled") continue;
    for (const h of r.value.hits) {
      const text = strip(h.comment_text || h.story_text || "");
      // Only real requests for paid work: the monthly hiring/freelancer threads, or posts that clearly ask for someone.
      const thread = /who is hiring|seeking freelancer|freelancer\?/i.test(h.story_title ?? "");
      const asks = /(\bSEEKING FREELANCER\b|\[hiring\]|\bwe('| a)re hiring\b|\bhiring (a|an) |\blooking for (a|an) (freelance|contract|part[- ]time)|\b(freelancer|contractor) (needed|wanted)\b)/i.test(text + " " + (h.title ?? ""));
      if (!(thread || asks) || text.startsWith(">")) continue;
      out.push({ id: "hn:" + h.objectID, source: "Hacker News", title: clip(h.title || text.split("\n")[0] || h.story_title || "Post", 140), text: clip(text, 900),
        url: `https://news.ycombinator.com/item?id=${h.objectID}`, posted: h.created_at_i * 1000, budget: "", who: h.author, tags: [] });
    }
  }
  return out;
};

const mastodon: Src = async (terms, since) => {
  const own = terms.slice(0, 4).map((t) => t.toLowerCase().replace(/[^a-z0-9]/g, "")).filter((w) => /^[a-z0-9]{3,30}$/.test(w));
  const tags = ["hiring", "fedihire", "freelance", "getfedihired", "remotework", "gig", ...own];
  const runs = await Promise.allSettled([...new Set(tags)].map((tag) =>
    getJSON<{ id: string; url: string; created_at: string; content: string; visibility: string; sensitive: boolean; reblog: unknown; account: { acct: string; bot: boolean; display_name: string }; tags: { name: string }[] }[]>(
      `https://mastodon.social/api/v1/timelines/tag/${tag}?limit=40`, 7000),
  ));
  const out: Omit<Gig, "score">[] = [];
  for (const r of runs) {
    if (r.status !== "fulfilled") continue;
    for (const s of r.value) {
      const posted = Date.parse(s.created_at);
      if (posted < since || s.visibility !== "public" || s.sensitive || s.reblog || s.account.bot || !s.url?.startsWith("https://")) continue;
      const text = strip(s.content);
      const tagged = s.tags.some((t) => /^(hiring|fedihire|jobopening|nowhiring)$/i.test(t.name));
      if (!tagged && !/\b(we('| a)re hiring|hiring (a|an)|looking for (a|an)|seeking (a|an)|(freelancer|contractor) (needed|wanted)|need (a|an) (freelance|designer|developer|writer|editor|illustrator|va))\b/i.test(text)) continue;
      if (/\b(commissions? (are )?open|available for (hire|work)|i'?m (a|an) freelance|hire me)\b/i.test(text)) continue; // people offering services, not gigs
      out.push({ id: "md:" + s.id, source: "Mastodon", title: clip(text.split("\n")[0], 140), text: clip(text, 900), url: s.url, posted, budget: "",
        who: s.account.display_name || s.account.acct, tags: s.tags.map((t) => "#" + t.name).slice(0, 6) });
    }
  }
  return out;
};

const GIG_TYPES = /contract|freelance|part[\s_-]?time|temporary|contractor|hourly|project/i;
const remotive: Src = async (terms, since) => {
  const runs = await Promise.allSettled(terms.slice(0, 3).map((t) =>
    getJSON<{ jobs: { id: number; url: string; title: string; company_name: string; job_type: string; publication_date: string; candidate_required_location: string; salary: string; description: string; tags: string[] }[] }>(
      `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(t)}&limit=100`)));
  const out: Omit<Gig, "score">[] = [];
  for (const r of runs) {
    if (r.status !== "fulfilled") continue;
    for (const j of r.value.jobs) {
      const posted = Date.parse(j.publication_date + (j.publication_date.endsWith("Z") ? "" : "Z"));
      if (posted < since || !GIG_TYPES.test(j.job_type)) continue;
      out.push({ id: "rm:" + j.id, source: "Remotive", title: j.title, text: clip(strip(j.description), 700), url: j.url, posted, budget: j.salary || "",
        who: `${j.company_name} · ${j.candidate_required_location || "Remote"}`, tags: [j.job_type.replace("_", " "), ...(j.tags ?? []).slice(0, 4)] });
    }
  }
  return out;
};

const jobicy: Src = async (_terms, since) => {
  const d = await getJSON<{ jobs: { id: number; url: string; jobTitle: string; companyName: string; jobType: string[] | string; jobGeo: string; jobExcerpt: string; pubDate: string; salaryMin?: number; salaryMax?: number; salaryCurrency?: string; jobIndustry?: string[] }[] }>(
    "https://jobicy.com/api/v2/remote-jobs?count=100");
  return d.jobs
    .filter((j) => Date.parse(j.pubDate) >= since && GIG_TYPES.test([j.jobType].flat().join(" ")))
    .map((j) => ({ id: "jc:" + j.id, source: "Jobicy", title: j.jobTitle, text: clip(strip(j.jobExcerpt), 600), url: j.url, posted: Date.parse(j.pubDate),
      budget: j.salaryMin ? `${j.salaryCurrency ?? "$"} ${j.salaryMin}${j.salaryMax ? "–" + j.salaryMax : ""}` : "", who: `${j.companyName} · ${j.jobGeo}`,
      tags: [[j.jobType].flat().join(", "), ...(j.jobIndustry ?? [])].filter(Boolean).slice(0, 4) }));
};

const himalayas: Src = async (_terms, since) => {
  const d = await getJSON<{ jobs: { guid: string; title: string; excerpt: string; companyName: string; employmentType: string; pubDate: number; applicationLink: string; minSalary?: number; maxSalary?: number; currency?: string; categories?: string[]; locationRestrictions?: string[] }[] }>(
    "https://himalayas.app/jobs/api?limit=100");
  return d.jobs
    .filter((j) => j.pubDate * 1000 >= since && GIG_TYPES.test(j.employmentType || ""))
    .map((j) => ({ id: "hm:" + j.guid, source: "Himalayas", title: j.title, text: clip(strip(j.excerpt || ""), 600), url: j.applicationLink || j.guid, posted: j.pubDate * 1000,
      budget: j.minSalary ? `${j.currency ?? "$"} ${j.minSalary}${j.maxSalary ? "–" + j.maxSalary : ""}` : "", who: `${j.companyName} · ${(j.locationRestrictions ?? []).join(", ") || "Remote"}`,
      tags: [j.employmentType, ...(j.categories ?? []).slice(0, 3)] }));
};

const arbeitnow: Src = async (_terms, since) => {
  const d = await getJSON<{ data: { slug: string; title: string; company_name: string; description: string; remote: boolean; url: string; tags: string[]; job_types: string[]; location: string; created_at: number }[] }>(
    "https://www.arbeitnow.com/api/job-board-api", 9000);
  return d.data
    .filter((j) => j.created_at * 1000 >= since && GIG_TYPES.test((j.job_types ?? []).join(" ")))
    .map((j) => ({ id: "an:" + j.slug, source: "Arbeitnow", title: j.title, text: clip(strip(j.description), 600), url: j.url, posted: j.created_at * 1000, budget: "",
      who: `${j.company_name} · ${j.remote ? "Remote" : j.location}`, tags: [...(j.job_types ?? []), ...(j.tags ?? []).slice(0, 3)] }));
};

const decode = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const wwr: Src = async (_terms, since) => {
  const r = await fetch("https://weworkremotely.com/remote-jobs.rss", { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000), cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  const xml = await r.text();
  const tag = (item: string, t: string) => decode(item.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1] ?? "").trim();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1])
    .map((it) => ({ it, posted: Date.parse(tag(it, "pubDate")), type: tag(it, "type") }))
    .filter((x) => x.posted >= since && GIG_TYPES.test(x.type))
    .map(({ it, posted, type }) => {
      const [company, ...rest] = tag(it, "title").split(": ");
      return { id: "ww:" + tag(it, "guid"), source: "We Work Remotely", title: rest.join(": ") || company, text: clip(strip(tag(it, "description")), 600), url: tag(it, "link"),
        posted, budget: "", who: `${company} · ${tag(it, "region") || "Remote"}`, tags: [type, tag(it, "category")].filter(Boolean) };
    });
};

// Bluesky's search needs a signed-in account. With BSKY_HANDLE + BSKY_APP_PASSWORD (an app
// password from Settings → App passwords) it searches public posts through the official API.
let bskyToken: { jwt: string; at: number } | null = null;
const bluesky: Src = async (terms, since) => {
  const handle = process.env.BSKY_HANDLE, pass = process.env.BSKY_APP_PASSWORD;
  if (!handle || !pass) return [];
  if (!bskyToken || Date.now() - bskyToken.at > 60 * 60_000) {
    const r = await fetch("https://bsky.social/xrpc/com.atproto.server.createSession", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify({ identifier: handle, password: pass }), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("bluesky auth " + r.status);
    bskyToken = { jwt: ((await r.json()) as { accessJwt: string }).accessJwt, at: Date.now() };
  }
  const runs = await Promise.allSettled(terms.slice(0, 4).map(async (t) => {
    const r = await fetch(`https://bsky.social/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(`${t} (hiring OR "looking for" OR freelance OR contract)`)}&sort=latest&since=${new Date(since).toISOString()}&limit=100`,
      { headers: { Authorization: `Bearer ${bskyToken!.jwt}`, "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    return ((await r.json()) as { posts: { uri: string; author: { handle: string; displayName?: string }; record: { text: string; createdAt: string } }[] }).posts;
  }));
  const out: Omit<Gig, "score">[] = [];
  for (const r of runs) {
    if (r.status !== "fulfilled") continue;
    for (const p of r.value) {
      const text = p.record.text, posted = Date.parse(p.record.createdAt);
      if (posted < since || /\b(available for (hire|work)|hire me|commissions? (are )?open)\b/i.test(text)) continue;
      if (!/\b(hiring|looking for|seeking|need(ed)?|wanted)\b/i.test(text)) continue;
      out.push({ id: "bs:" + p.uri, source: "Bluesky", title: clip(text.split("\n")[0], 140), text: clip(text, 900),
        url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split("/").pop()}`, posted, budget: "", who: p.author.displayName || p.author.handle, tags: [] });
    }
  }
  return out;
};

const SOURCES: [string, Src][] = [["Freelancer", freelancer], ["Hacker News", hackerNews], ["Mastodon", mastodon], ["Bluesky", bluesky], ["We Work Remotely", wwr], ["Remotive", remotive], ["Jobicy", jobicy], ["Himalayas", himalayas], ["Arbeitnow", arbeitnow]];

/** Live search across every source. Results are cached for 3 minutes per query. */
export async function searchGigs(db: Database, terms: string[], hours: number): Promise<GigSearch> {
  const h = Math.max(1, Math.min(12, Math.round(hours)));
  const key = h + "|" + [...terms].sort().join("|");
  const now = Date.now();
  const [hit] = await db`SELECT result FROM hq_gig_cache WHERE key=${key} AND at>${now - 3 * 60_000}`;
  if (hit) return { ...(hit.result as GigSearch), cached: true };

  const since = now - h * HOUR;
  const extra = related(terms);
  const all = [...terms, ...extra];
  const t0 = Date.now();
  const runs = await Promise.all(SOURCES.map(async ([name, fn]) => {
    const s = Date.now();
    try { const rows = await fn(all, since); return { name, rows, ok: true, ms: Date.now() - s }; }
    catch { return { name, rows: [] as Omit<Gig, "score">[], ok: false, ms: Date.now() - s }; }
  }));
  const seen = new Set<string>(), gigs: Gig[] = [];
  const sources = runs.map((r) => {
    let count = 0;
    for (const g of r.rows) {
      // Same client often reposts one project as "Title -- 2", "Title -- 3".
      const dedupe = g.source + "|" + g.title.toLowerCase().replace(/\s*--\s*\d+\s*$/, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70);
      if (seen.has(g.id) || seen.has(dedupe)) continue;
      const score = scoreGig(g, terms, extra, now, h);
      if (!score) continue;
      seen.add(g.id); seen.add(dedupe);
      gigs.push({ ...g, score });
      count++;
    }
    return { name: r.name, ok: r.ok, count, ms: r.ms };
  });
  gigs.sort((a, b) => b.score - a.score || b.posted - a.posted);
  const result: GigSearch = { gigs: gigs.slice(0, 250), sources: sources.filter((x) => x.name !== "Bluesky" || process.env.BSKY_HANDLE), hours: h, terms, related: extra, took: Date.now() - t0, cached: false };
  await db`INSERT INTO hq_gig_cache(key,at,result) VALUES(${key},${now},${JSON.stringify(result)}::jsonb)
    ON CONFLICT (key) DO UPDATE SET at=EXCLUDED.at, result=EXCLUDED.result`;
  await db`DELETE FROM hq_gig_cache WHERE at<${now - HOUR}`;
  return result;
}

/** Search the user's own accounts on networks that don't allow automated access. Opens in their browser. */
export function elsewhere(q: string) {
  const e = encodeURIComponent(q);
  return [
    { name: "LinkedIn posts (past 24h)", url: `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(q + " hiring freelance")}&datePosted=%22past-24h%22&sortBy=%22date_posted%22` },
    { name: "X / Twitter (latest)", url: `https://x.com/search?q=${encodeURIComponent(`(${q}) (hiring OR freelance OR contract) -filter:replies`)}&f=live` },
    { name: "Facebook posts", url: `https://www.facebook.com/search/posts/?q=${encodeURIComponent(q + " freelance")}` },
    { name: "Reddit r/forhire (new)", url: `https://www.reddit.com/r/forhire/search/?q=${encodeURIComponent("[Hiring] " + q)}&restrict_sr=1&sort=new` },
    { name: "Upwork (newest)", url: `https://www.upwork.com/nx/search/jobs/?q=${e}&sort=recency` },
    { name: "Bluesky (latest)", url: `https://bsky.app/search?q=${encodeURIComponent(q + " hiring")}` },
  ];
}
