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
export type GigSearch = { gigs: Gig[]; sources: { name: string; ok: boolean; count: number; ms: number }[]; hours: number; terms: string[]; took: number; cached: boolean };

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

function scoreGig(g: Omit<Gig, "score">, terms: string[], now: number, hours: number) {
  const title = g.title.toLowerCase(), body = (g.text + " " + g.tags.join(" ")).toLowerCase();
  let s = 0, hit = false;
  for (const t of terms) {
    if (title.includes(t)) { s += 40; hit = true; continue; }
    if (body.includes(t)) { s += 22; hit = true; continue; }
    const ws = words(t);
    if (!ws.length) continue;
    const inTitle = ws.filter((w) => title.includes(w)).length, inBody = ws.filter((w) => body.includes(w)).length;
    if (inTitle === ws.length) { s += 30; hit = true; } else if (inBody === ws.length) { s += 16; hit = true; } else s += inTitle * 5 + inBody * 2;
  }
  if (!hit) return 0;
  const age = (now - g.posted) / (hours * HOUR);
  return Math.round(Math.min(60, s) + 40 * Math.max(0, 1 - age));
}

// ── Sources ──────────────────────────────────────────────────────────────────

type Src = (terms: string[], since: number) => Promise<Omit<Gig, "score">[]>;

const freelancer: Src = async (terms, since) => {
  const qs = terms.slice(0, 4);
  const runs = await Promise.allSettled(qs.map((q) =>
    getJSON<{ result: { projects: { id: number; title: string; seo_url: string; preview_description?: string; description?: string; time_submitted: number; type: string; budget?: { minimum?: number; maximum?: number | null }; currency?: { sign?: string; code?: string }; jobs?: { name: string }[]; bid_stats?: { bid_count?: number } }[] } }>(
      `https://www.freelancer.com/api/projects/0.1/projects/active/?query=${encodeURIComponent(q)}&limit=60&sort_field=time_submitted&full_description=true&job_details=true`),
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
  const tags = ["hiring", "fedihire", "freelance", "getfedihired", "remotework", "gig", ...terms.flatMap((t) => words(t)).filter((w) => /^[a-z0-9]{3,24}$/.test(w)).slice(0, 2)];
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

const SOURCES: [string, Src][] = [["Freelancer", freelancer], ["Hacker News", hackerNews], ["Mastodon", mastodon], ["Remotive", remotive], ["Jobicy", jobicy], ["Himalayas", himalayas], ["Arbeitnow", arbeitnow]];

/** Live search across every source. Results are cached for 3 minutes per query. */
export async function searchGigs(db: Database, terms: string[], hours: number): Promise<GigSearch> {
  const h = Math.max(1, Math.min(12, Math.round(hours)));
  const key = h + "|" + [...terms].sort().join("|");
  const now = Date.now();
  const [hit] = await db`SELECT result FROM hq_gig_cache WHERE key=${key} AND at>${now - 3 * 60_000}`;
  if (hit) return { ...(hit.result as GigSearch), cached: true };

  const since = now - h * HOUR;
  const t0 = Date.now();
  const runs = await Promise.all(SOURCES.map(async ([name, fn]) => {
    const s = Date.now();
    try { const rows = await fn(terms, since); return { name, rows, ok: true, ms: Date.now() - s }; }
    catch { return { name, rows: [] as Omit<Gig, "score">[], ok: false, ms: Date.now() - s }; }
  }));
  const seen = new Set<string>(), gigs: Gig[] = [];
  const sources = runs.map((r) => {
    let count = 0;
    for (const g of r.rows) {
      // Same client often reposts one project as "Title -- 2", "Title -- 3".
      const dedupe = g.source + "|" + g.title.toLowerCase().replace(/\s*--\s*\d+\s*$/, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70);
      if (seen.has(g.id) || seen.has(dedupe)) continue;
      const score = scoreGig(g, terms, now, h);
      if (!score) continue;
      seen.add(g.id); seen.add(dedupe);
      gigs.push({ ...g, score });
      count++;
    }
    return { name: r.name, ok: r.ok, count, ms: r.ms };
  });
  gigs.sort((a, b) => b.score - a.score || b.posted - a.posted);
  const result: GigSearch = { gigs: gigs.slice(0, 150), sources, hours: h, terms, took: Date.now() - t0, cached: false };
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
