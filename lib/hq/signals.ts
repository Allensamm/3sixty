/* eslint-disable @typescript-eslint/no-explicit-any -- untyped JSON from third-party APIs */
import { jsonText, type Database } from "@/db/postgres";
import { clean } from "@/lib/scout/model";

type Post = { source: string; author: string; url: string; text: string; posted: number };
const day = 86_400_000;
const UA = "3sixty/2.0 (interest signals)";

const ask =
  /\b(?:looking for|look(?:ing)? to hire|need(?:s|ed)? (?:a|an|some|help|someone)|seeking|in search of|searching for|anyone (?:know|recommend|here)|can (?:anyone|someone|you) recommend|recommendations? for|who can help|hiring|iso\b|would love (?:a|an) (?:intro|recommendation)|want to hire|any (?:leads|recs) (?:on|for))\b/i;
const pitch =
  /\b(?:hire me|i offer|we offer|available for (?:hire|work|projects)|dm me for|my services|our services|book a call|check out my|i(?:'m| am) (?:a|an) (?:freelance|independent))\b/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function read(url: string): Promise<any> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
async function hackerNews(term: string, since: number): Promise<Post[]> {
  const d = await read(
    `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(term)}&tags=(story,comment)&hitsPerPage=60&numericFilters=created_at_i>${Math.floor(since / 1000)}`,
  );
  return (d.hits ?? []).map((h: any) => ({
    source: "Hacker News",
    author: h.author || "HN user",
    url: "https://news.ycombinator.com/item?id=" + h.objectID,
    text: clean(clean(h.comment_text || h.story_text || h.title || "")),
    posted: (h.created_at_i ?? 0) * 1000,
  }));
}
async function mastodon(term: string): Promise<Post[]> {
  const tag = term.replace(/[^a-z0-9]/gi, "");
  if (tag.length < 3) return [];
  const d = await read(`https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=40`);
  return (Array.isArray(d) ? d : []).map((s: any) => ({
    source: "Mastodon",
    author: "@" + (s.account?.acct || "user"),
    url: s.url || s.uri,
    text: clean(clean(s.content || "")),
    posted: Date.parse(s.created_at) || 0,
  }));
}

/** True when a post asks for the service rather than advertising it. */
export function wants(text: string, keywords: string[]) {
  if (!text || text.length > 3000 || pitch.test(text)) return false;
  return text.split(/(?<=[.!?\n])\s+/).some((sentence) => {
    const a = ask.exec(sentence);
    if (!a) return false;
    return keywords.some((k) => {
      const m = new RegExp("\\b" + esc(k) + "\\b", "i").exec(sentence);
      return !!m && Math.abs(m.index - a.index) < 120;
    });
  });
}

export async function scanSignals(db: Database, userId?: string) {
  const now = Date.now();
  const services = (userId
    ? await db`SELECT * FROM hq_services WHERE user_id=${userId}`
    : await db`SELECT s.* FROM hq_services s JOIN hq_users u ON u.id=s.user_id
        WHERE s.checked<${now - 30 * 60_000} AND (u.plan_until>${now} OR u.trial_ends>${now}) ORDER BY s.checked LIMIT 60`) as {
    id: string; user_id: string; label: string; keywords: string[]; checked: number;
  }[];
  let found = 0;
  for (const s of services) {
    const since = Math.max(now - 7 * day, s.checked - day);
    const posts: Post[] = [];
    for (const k of s.keywords.slice(0, 4)) {
      const got = await Promise.allSettled([hackerNews(k, since), mastodon(k)]);
      for (const g of got) if (g.status === "fulfilled") posts.push(...g.value);
    }
    const fresh = posts.filter((p) => p.url && p.posted >= now - 7 * day && wants(p.text, s.keywords));
    const unique = [...new Map(fresh.map((p) => [p.url, p])).values()].slice(0, 30);
    const rows = unique.length
      ? await db.query(
          `INSERT INTO hq_signals(id,user_id,service_id,source,author,url,text,posted,created)
           SELECT gen_random_uuid()::text,$1,$2,source,author,url,left(text,1200),posted,$3
           FROM jsonb_to_recordset($4::jsonb) AS p(source text,author text,url text,text text,posted bigint)
           ON CONFLICT(user_id,url) DO NOTHING RETURNING author,source`,
          [s.user_id, s.id, now, jsonText(unique)],
        )
      : [];
    await db`UPDATE hq_services SET checked=${now} WHERE id=${s.id}`;
    if (rows.length) {
      found += rows.length;
      await db`INSERT INTO hq_activity(id,user_id,kind,title,body,link,created) VALUES(
        ${crypto.randomUUID()},${s.user_id},'signal',
        ${rows.length === 1 ? `Someone is looking for ${s.label}` : `${rows.length} people are looking for ${s.label}`},
        ${`${rows[0].author} on ${rows[0].source}${rows.length > 1 ? ` and ${rows.length - 1} more` : ""}. Reach out while the post is fresh.`},
        '/jobs?view=signals',${now})`;
    }
  }
  return { services: services.length, found };
}
