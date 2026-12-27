import { jsonText, type Database } from "@/db/postgres";
import { adapters, ApiError } from "./sources";
import { match, type Job } from "./model";
import type { Report, Run, Dashboard, JobVisit } from "./types";

const minute = 60_000,
  day = 86_400_000;
type State = {
  id: string;
  checked: number;
  success: number;
  next: number;
  cursor: string;
  report: Report;
};
const fresh =
  "(l.expires=0 OR l.expires>$1) AND l.updated>$2 AND (l.source!='freelancer' OR l.updated>$3)";
// Suppress both a duplicate from another directory and an edited listing with the same source ID.
const unopened =
  "NOT EXISTS (SELECT 1 FROM job_history h WHERE h.fingerprint=l.fingerprint OR h.listing_id=l.id)";
const freshArgs = (now: number) => [now, now - 7 * day, now - day];
const fields = [
  "id",
  "source",
  "title",
  "company",
  "location",
  "regions",
  "tags",
  "detail",
  "url",
  "apply",
  "rate",
  "kind",
  "score",
  "posted",
  "seen",
  "updated",
  "expires",
  "fingerprint",
  "contact",
];
const updates = fields
  .filter((k) => k !== "id" && k !== "seen")
  .map((k) => k + "=EXCLUDED." + k)
  .join(", ");
const saveListings =
  "INSERT INTO listings SELECT * FROM jsonb_populate_recordset(NULL::listings, $1::jsonb) ON CONFLICT (id) DO UPDATE SET " +
  updates;

export async function runScan(db: Database) {
  const now = Date.now(),
    id = crypto.randomUUID();
  const [, claim] = await db.transaction([
    db`UPDATE scans SET status='interrupted', finished=${now}
       WHERE finished IS NULL AND (started<${now - 10 * minute} OR
         (started<${now - 3 * minute} AND NOT EXISTS(SELECT 1 FROM source_state WHERE checked>=scans.started)))`,
    db`INSERT INTO scans(id,started,status) SELECT ${id},${now},'running'
       WHERE NOT EXISTS(SELECT 1 FROM scans WHERE finished IS NULL OR started>${now - minute})
       ON CONFLICT DO NOTHING RETURNING id`,
  ]);
  if (!claim.length)
    return {
      status: "coalesced",
      message: "Another scan is running or just finished.",
    };
  try {
    const states = new Map(
      ((await db`SELECT * FROM source_state`) as State[]).map((s) => [s.id, s]),
    );
    const reports: Report[] = [];
    const queue = [...adapters];
    async function work() {
      for (let a = queue.shift(); a; a = queue.shift()) {
        const previous = states.get(a.id);
        const report: Report = {
          id: a.id,
          status: "ok",
          read: 0,
          matched: 0,
          time: now,
          note: "",
        };
        if (
          previous &&
          previous.next > now + (a.interval === 15 * minute ? 15_000 : 0)
        ) {
          reports.push({
            ...report,
            status: "waiting",
            note:
              "Next source refresh " + new Date(previous.next).toISOString(),
          });
          continue;
        }
        let next = now + a.interval,
          cursor = previous?.cursor || "",
          success = previous?.success || 0;
        const writes = [];
        try {
          const result = await a.pull(cursor);
          const unique = new Map<string, Job>(),
            rawIds = new Set<string>();
          for (const r of result.jobs) {
            rawIds.add(String(r.id));
            const job = match(a.id, r, now);
            if (job) unique.set(job.id, job);
          }
          const jobs = [...unique.values()].map((j) => ({
            ...j,
            seen: now,
            updated: now,
          }));
          report.read = rawIds.size;
          report.matched = jobs.length;
          report.note = result.note;
          for (let i = 0; i < jobs.length; i += 100)
            writes.push(
              db.query(saveListings, [jsonText(jobs.slice(i, i + 100))]),
            );
          if (["squarespace", "airapps", "fsstudio", "remotive"].includes(a.id))
            writes.push(
              db`DELETE FROM listings WHERE source=${a.id} AND updated<${now}`,
            );
          cursor = result.cursor;
          success = now;
        } catch (error) {
          writes.length = 0;
          report.status = "error";
          report.note =
            error instanceof Error
              ? error.message.slice(0, 170)
              : "Directory unavailable";
          next =
            now +
            Math.max(a.interval, error instanceof ApiError ? error.retry : 0);
        }
        writes.push(db`INSERT INTO source_state(id,checked,success,next,cursor,report) VALUES(${a.id},${now},${success},${next},${cursor},${JSON.stringify(report)}::jsonb)
          ON CONFLICT(id) DO UPDATE SET checked=EXCLUDED.checked,success=EXCLUDED.success,next=EXCLUDED.next,cursor=EXCLUDED.cursor,report=EXCLUDED.report`);
        await db.transaction(writes);
        reports.push(report);
      }
    }
    const workers = await Promise.allSettled([work(), work(), work()]);
    for (const result of workers)
      if (result.status === "rejected") throw result.reason;
    const inspected = reports.reduce((n, r) => n + r.read, 0);
    const errors = reports.filter((r) => r.status === "error").length,
      successes = reports.filter((r) => r.status === "ok").length;
    const status = errors
      ? successes
        ? "partial"
        : "failed"
      : successes
        ? "complete"
        : "up to date";
    const [updated] = await db.transaction([
      db`UPDATE scans SET finished=${Date.now()},status=${status},inspected=${inspected},reports=${JSON.stringify(reports)}::jsonb,
        added=(SELECT COUNT(*) FROM (SELECT fingerprint FROM listings GROUP BY fingerprint HAVING MIN(seen)=${now}) AS discovered)
        WHERE id=${id} RETURNING added`,
      db`DELETE FROM listings WHERE (source='freelancer' AND updated<${now - day}) OR updated<${now - 7 * day} OR (expires>0 AND expires<${now})`,
      db`DELETE FROM scans WHERE finished IS NOT NULL AND started<${now - 30 * day}`,
    ]);
    return { id, status, inspected, added: updated[0].added };
  } catch (error) {
    await db`UPDATE scans SET status='interrupted',finished=${Date.now()} WHERE id=${id}`;
    throw error;
  }
}
function nextScheduledScan(after: number) {
  const interval = 15 * minute,
    offset = 7 * minute;
  return (Math.floor((after - offset) / interval) + 1) * interval + offset;
}
export async function dashboard(db: Database): Promise<Dashboard> {
  const now = Date.now();
  const [states, history, counts] = await db.transaction([
    db`SELECT * FROM source_state`,
    db`SELECT * FROM scans ORDER BY started DESC LIMIT 30`,
    db.query(
      `SELECT COUNT(DISTINCT l.fingerprint) FILTER (WHERE ${unopened}) AS total,
        COUNT(DISTINCT l.fingerprint) FILTER (WHERE score>=80 AND ${unopened}) AS strong,
        COUNT(DISTINCT s.fingerprint) AS saved
        FROM listings l LEFT JOIN saved s ON s.fingerprint=l.fingerprint WHERE ${fresh}`,
      freshArgs(now),
    ),
  ]);
  const last = (history as Run[])[0] || null;
  const directories = adapters.map((a) => {
    const state = (states as State[]).find((v) => v.id === a.id);
    return {
      id: a.id,
      name: a.name,
      url: a.url,
      area: a.area,
      scope: a.scope,
      interval: a.interval,
      report: state?.report ?? null,
      checked: state?.checked || 0,
      next: state?.next || 0,
      success: state?.success || 0,
    };
  });
  return {
    total: counts[0].total,
    strong: counts[0].strong,
    saved: counts[0].saved,
    active: directories.filter((d) => d.report?.status === "ok").length,
    last,
    directories,
    history: history as Run[],
    next: nextScheduledScan(last?.started ?? now),
  };
}
export async function listJobs(db: Database, q: URLSearchParams) {
  const clauses = [fresh],
    args: (string | number)[] = freshArgs(Date.now());
  const term = (q.get("q") || "").trim().slice(0, 200);
  if (term) {
    args.push(term);
    clauses.push(
      "strpos(lower(title||' '||company||' '||tags||' '||detail),lower($" +
        args.length +
        "))>0",
    );
  }
  for (const [key, column] of [
    ["region", "regions"],
    ["source", "source"],
    ["topic", "tags"],
  ]) {
    const value = q.get(key);
    if (!value) continue;
    const bind = "$" + args.push(value);
    clauses.push(
      key === "source"
        ? column + "=" + bind
        : "strpos('|'||" + column + "||'|','|'||" + bind + "||'|')>0",
    );
  }
  clauses.push(q.get("saved") === "1" ? "s.fingerprint IS NOT NULL" : unopened);
  const base =
    " FROM listings l LEFT JOIN saved s ON s.fingerprint=l.fingerprint WHERE " +
    clauses.join(" AND ");
  const pick =
    "WITH filtered AS (SELECT l.*, (s.fingerprint IS NOT NULL)::int AS saved, COUNT(*) OVER(PARTITION BY l.fingerprint) AS copies, ROW_NUMBER() OVER(PARTITION BY l.fingerprint ORDER BY score DESC, posted DESC, id) AS rank" +
    base +
    ") ";
  const sort =
    q.get("sort") === "match"
      ? "score DESC, (regions LIKE '%|US|%' OR regions LIKE '%|EU|%') DESC, posted DESC"
      : "posted DESC, score DESC";
  const page = Math.max(
    0,
    Math.min(1_000_000, Math.floor(Number(q.get("page")) || 0)),
  );
  const [jobs, count] = await db.transaction([
    db.query(
      pick +
        "SELECT * FROM filtered WHERE rank=1 ORDER BY " +
        sort +
        ", id LIMIT 18 OFFSET $" +
        (args.length + 1),
      [...args, page * 18],
    ),
    db.query("SELECT COUNT(DISTINCT l.fingerprint) AS n" + base, args),
  ]);
  return { jobs: jobs as Job[], total: count[0].n, page };
}
export async function bookmark(db: Database, id: string, save: boolean) {
  const rows = await db`SELECT fingerprint FROM listings WHERE id=${id}`;
  if (!rows.length) return false;
  if (save)
    await db`INSERT INTO saved(fingerprint,added) VALUES(${rows[0].fingerprint},${Date.now()}) ON CONFLICT DO NOTHING`;
  else await db`DELETE FROM saved WHERE fingerprint=${rows[0].fingerprint}`;
  return true;
}

export async function recordJobOpen(db: Database, id: string) {
  const result = await db`WITH target AS (
    SELECT fingerprint,id,source,title,url FROM listings WHERE id=${id}
  ), recorded AS (
    INSERT INTO job_history(fingerprint,listing_id,source,title,url,opened)
    SELECT fingerprint,id,source,title,url,(extract(epoch FROM clock_timestamp())*1000)::bigint FROM target
    ON CONFLICT DO NOTHING RETURNING fingerprint
  )
  SELECT EXISTS(SELECT 1 FROM target) OR EXISTS(SELECT 1 FROM job_history WHERE listing_id=${id}) AS found,
         EXISTS(SELECT 1 FROM recorded) AS moved`;
  return result[0] as { found: boolean; moved: boolean };
}

export async function listJobHistory(db: Database, query: URLSearchParams) {
  const page = Math.max(
    0,
    Math.min(1_000_000, Math.floor(Number(query.get("page")) || 0)),
  );
  const [visits, count] = await db.transaction([
    db.query(
      `WITH visits AS (
      SELECT * FROM job_history ORDER BY opened DESC, fingerprint LIMIT 18 OFFSET $4
    ) SELECT h.*, current.job FROM visits h
      LEFT JOIN LATERAL (
        SELECT to_jsonb(l) || jsonb_build_object('saved', (s.fingerprint IS NOT NULL)::int) AS job
        FROM listings l LEFT JOIN saved s ON s.fingerprint=l.fingerprint
        WHERE (l.id=h.listing_id OR l.fingerprint=h.fingerprint) AND ${fresh}
        ORDER BY (l.id=h.listing_id) DESC, l.posted DESC,l.id LIMIT 1
      ) AS current ON true ORDER BY h.opened DESC,h.fingerprint`,
      [...freshArgs(Date.now()), page * 18],
    ),
    db`SELECT COUNT(*) AS n FROM job_history`,
  ]);
  return { visits: visits as JobVisit[], total: count[0].n, page };
}
