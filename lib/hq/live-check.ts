import type { Role } from "./types";

// Confirms a posting is still open, straight from the employer's job system, just
// before it's delivered. "closed" = definitely gone; "unknown" = couldn't confirm.
export type Live = "open" | "closed" | "unknown";
const UA = "3sixty/2.0 (posting check; +https://3sixty.app)";

async function status(url: string, ms = 8000) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json,text/html" }, redirect: "follow", signal: AbortSignal.timeout(ms), cache: "no-store" });
  return r;
}
const gone = (code: number) => code === 404 || code === 410;
const CLOSED_TEXT = /(no longer (available|accepting|open)|position (has been )?(filled|closed)|job (has )?(expired|closed)|this (job|role|posting) (is )?(closed|no longer)|not accepting applications)/i;

// Board listings are shared by every role on the board, so fetch each once per run.
const boards = new Map<string, Promise<Set<string> | null>>();
function boardIds(key: string, url: string, pick: (d: unknown) => string[]) {
  if (!boards.has(key))
    boards.set(key, status(url, 10000).then(async (r) => (r.ok ? new Set(pick(await r.json())) : null)).catch(() => null));
  return boards.get(key)!;
}

export async function checkLive(role: Pick<Role, "id" | "url">): Promise<Live> {
  const [ats, slug, ...rest] = role.id.split(":");
  const id = rest.join(":");
  try {
    if (ats === "greenhouse") {
      const r = await status(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${id}`);
      return r.ok ? "open" : gone(r.status) ? "closed" : "unknown";
    }
    if (ats === "lever") {
      const r = await status(`https://api.lever.co/v0/postings/${slug}/${id}`);
      return r.ok ? "open" : gone(r.status) ? "closed" : "unknown";
    }
    if (ats === "smartrecruiters") {
      const r = await status(`https://api.smartrecruiters.com/v1/companies/${slug}/postings/${id}`);
      return r.ok ? "open" : gone(r.status) ? "closed" : "unknown";
    }
    if (ats === "ashby") {
      const ids = await boardIds("ashby:" + slug, `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
        (d) => ((d as { jobs?: { id: string; isListed?: boolean }[] }).jobs ?? []).filter((j) => j.isListed !== false).map((j) => j.id));
      return ids ? (ids.has(id) ? "open" : "closed") : "unknown";
    }
    if (ats === "workable") {
      const ids = await boardIds("workable:" + slug, `https://apply.workable.com/api/v1/widget/accounts/${slug}`,
        (d) => ((d as { jobs?: { shortcode: string }[] }).jobs ?? []).map((j) => j.shortcode));
      return ids ? (ids.has(id) ? "open" : "closed") : "unknown";
    }
    // Job feeds: open the posting itself.
    const r = await status(role.url);
    if (gone(r.status)) return "closed";
    if (!r.ok) return "unknown";
    const html = (await r.text()).slice(0, 200_000);
    return CLOSED_TEXT.test(html) ? "closed" : "open";
  } catch {
    return "unknown";
  }
}

/** Clear the per-run board cache (call at the start of each agent run). */
export const resetLiveCache = () => boards.clear();
