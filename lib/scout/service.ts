import { adapters, ApiError } from "./sources";
import { match, type Job } from "./model";
import type { Report, Run, Dashboard } from "./types";

const mins = 60_000,
  day = 86400_000;
type State = {
  id: string;
  checked: number;
  success: number;
  next: number;
  cursor: string;
  report: string;
};
type ScanRow = Omit<Run, "reports"> & { reports: string };
function unpack(row: ScanRow): Run {
  return { ...row, reports: JSON.parse(row.reports) };
}
const fresh =
  "(expires=0 OR expires>?) AND updated>? AND (source!='freelancer' OR updated>?)";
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
  "expires",
  "fingerprint",
];
const selectJson = fields
  .map((x) => "json_extract(value,'$." + x + "')")
  .join(",");
const upsert =
  "INSERT INTO listings (" +
  fields.join(",") +
  ",seen,updated) SELECT " +
  selectJson +
  ",?,? FROM json_each(?) WHERE 1 ON CONFLICT(id) DO UPDATE SET " +
  fields
    .filter((x) => x !== "id")
    .map((x) => x + "=excluded." + x)
    .join(",") +
  ",updated=excluded.updated";

export async function runScan(db: D1Database) {
  const now = Date.now(),
    id = crypto.randomUUID();
  await db
    .prepare(
      "UPDATE scans SET status='interrupted', finished=? WHERE finished IS NULL AND (started<? OR (started<? AND NOT EXISTS (SELECT 1 FROM source_state WHERE checked>=scans.started)))",
    )
    .bind(now, now - 10 * mins, now - 3 * mins)
    .run();
  const lock = await db
    .prepare(
      "INSERT INTO scans(id,started,status) SELECT ?,?,'running' WHERE NOT EXISTS (SELECT 1 FROM scans WHERE finished IS NULL OR started>?)",
    )
    .bind(id, now, now - 60_000)
    .run();
  if (!lock.meta.changes)
    return {
      status: "coalesced",
      message: "Another scan is running or just finished.",
    };
  try {
    const states = new Map(
      (await db.prepare("SELECT * FROM source_state").all<State>()).results.map(
        (s) => [s.id, s],
      ),
    );
    const reports: Report[] = [];
    const queue = [...adapters];
    const work = async () => {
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
          previous.next > now + (a.interval === 15 * mins ? 15_000 : 0)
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
        try {
          const result = await a.pull(cursor);
          const unique = new Map<string, Job>();
          const rawIds = new Set<string>();
          for (const r of result.jobs) {
            rawIds.add(String(r.id));
            const job = match(a.id, r, now);
            if (job) unique.set(job.id, job);
          }
          const jobs = [...unique.values()];
          report.read = rawIds.size;
          report.matched = jobs.length;
          report.note = result.note;
          const statements: D1PreparedStatement[] = [];
          for (let i = 0; i < jobs.length; i += 15)
            statements.push(
              db
                .prepare(upsert)
                .bind(now, now, JSON.stringify(jobs.slice(i, i + 15))),
            );
          if (["squarespace", "airapps", "fsstudio", "remotive"].includes(a.id))
            statements.push(
              db
                .prepare("DELETE FROM listings WHERE source=? AND updated<?")
                .bind(a.id, now),
            );
          if (statements.length) await db.batch(statements);
          cursor = result.cursor;
          success = now;
        } catch (error) {
          report.status = "error";
          report.note =
            error instanceof Error
              ? error.message.slice(0, 170)
              : "Directory unavailable";
          const delay = error instanceof ApiError ? error.retry : 0;
          next = now + Math.max(a.interval, delay);
        }
        await db
          .prepare(
            "INSERT INTO source_state(id,checked,success,next,cursor,report) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,success=excluded.success,next=excluded.next,cursor=excluded.cursor,report=excluded.report",
          )
          .bind(a.id, now, success, next, cursor, JSON.stringify(report))
          .run();
        reports.push(report);
      }
    };
    await Promise.all([work(), work(), work()]);
    const inspected = reports.reduce((n, r) => n + r.read, 0);
    const count = await db
      .prepare(
        "SELECT count(*) AS n FROM (SELECT fingerprint FROM listings GROUP BY fingerprint HAVING MIN(seen)=?)",
      )
      .bind(now)
      .first<{ n: number }>();
    const errors = reports.filter((r) => r.status === "error").length;
    const successes = reports.filter((r) => r.status === "ok").length;
    const status = errors
      ? successes
        ? "partial"
        : "failed"
      : successes
        ? "complete"
        : "up to date";
    await db.batch([
      db
        .prepare(
          "UPDATE scans SET finished=?,status=?,inspected=?,added=?,reports=? WHERE id=?",
        )
        .bind(
          Date.now(),
          status,
          inspected,
          count?.n || 0,
          JSON.stringify(reports),
          id,
        ),
      db
        .prepare(
          "DELETE FROM listings WHERE (source='freelancer' AND updated<?) OR updated<? OR (expires>0 AND expires<?)",
        )
        .bind(now - day, now - 7 * day, now),
      db
        .prepare("DELETE FROM scans WHERE finished IS NOT NULL AND started<?")
        .bind(now - 30 * day),
    ]);
    return { id, status, inspected, added: count?.n || 0 };
  } catch (e) {
    await db
      .prepare("UPDATE scans SET status='interrupted',finished=? WHERE id=?")
      .bind(Date.now(), id)
      .run();
    throw e;
  }
}
function nextScheduledScan(after: number) {
  // The GitHub workflow runs at minutes 07, 22, 37 and 52 of each UTC hour.
  const interval = 15 * mins;
  const offset = 7 * mins;
  return (Math.floor((after - offset) / interval) + 1) * interval + offset;
}

export async function dashboard(db: D1Database): Promise<Dashboard> {
  const now = Date.now();
  const [states, runs, counts] = await Promise.all([
    db.prepare("SELECT * FROM source_state").all<State>(),
    db
      .prepare("SELECT * FROM scans ORDER BY started DESC LIMIT 30")
      .all<ScanRow>(),
    db
      .prepare(
        "SELECT COUNT(DISTINCT l.fingerprint) as total, COUNT(DISTINCT CASE WHEN score>=80 THEN l.fingerprint END) AS strong, COUNT(DISTINCT s.fingerprint) AS saved FROM listings l LEFT JOIN saved s ON s.fingerprint=l.fingerprint WHERE " +
          fresh,
      )
      .bind(...freshArgs(now))
      .first<{ total: number; strong: number; saved: number }>(),
  ]);
  const history = runs.results.map(unpack),
    last = history[0] || null;
  const directories = adapters.map((a) => {
    const s = states.results.find((r) => r.id === a.id);
    return {
      id: a.id,
      name: a.name,
      url: a.url,
      area: a.area,
      scope: a.scope,
      interval: a.interval,
      report: s ? JSON.parse(s.report) : null,
      checked: s?.checked || 0,
      next: s?.next || 0,
      success: s?.success || 0,
    };
  });
  return {
    total: counts?.total || 0,
    strong: counts?.strong || 0,
    saved: counts?.saved || 0,
    active: directories.filter((s) => s.report?.status === "ok").length,
    last,
    directories,
    history,
    next: nextScheduledScan(last?.started ?? now),
  };
}
export async function listJobs(db: D1Database, q: URLSearchParams) {
  const clauses = [fresh],
    args: (string | number)[] = [...freshArgs(Date.now())];
  const term = (q.get("q") || "").trim().slice(0, 200);
  if (term) {
    clauses.push(
      "instr(lower(title||' '||company||' '||tags||' '||detail),lower(?))>0",
    );
    args.push(term);
  }
  for (const [key, column] of [
    ["region", "regions"],
    ["source", "source"],
    ["topic", "tags"],
  ]) {
    const val = q.get(key);
    if (!val) continue;
    if (key === "source") {
      clauses.push(column + "=?");
      args.push(val);
    } else {
      clauses.push("instr('|'||" + column + "||'|','|'||?||'|')>0");
      args.push(val);
    }
  }
  if (q.get("saved") === "1") clauses.push("s.fingerprint IS NOT NULL");
  const base =
    " FROM listings l LEFT JOIN saved s ON s.fingerprint=l.fingerprint WHERE " +
    clauses.join(" AND ");
  const pick =
    "WITH filtered AS (SELECT l.*, s.fingerprint IS NOT NULL AS saved, COUNT(*) OVER(PARTITION BY l.fingerprint) AS copies, ROW_NUMBER() OVER(PARTITION BY l.fingerprint ORDER BY score DESC, posted DESC, id ASC) AS rank" +
    base +
    ") ";
  const sort =
    q.get("sort") === "match"
      ? "score DESC, (regions LIKE '%|US|%' OR regions LIKE '%|EU|%') DESC, posted DESC"
      : "posted DESC, score DESC";
  const page = Math.max(0, Math.floor(Number(q.get("page")) || 0));
  const [jobs, count] = await Promise.all([
    db
      .prepare(
        pick +
          "SELECT * FROM filtered WHERE rank=1 ORDER BY " +
          sort +
          ", id LIMIT 18 OFFSET ?",
      )
      .bind(...args, page * 18)
      .all<Job>(),
    db
      .prepare("SELECT COUNT(DISTINCT l.fingerprint) AS n" + base)
      .bind(...args)
      .first<{ n: number }>(),
  ]);
  return { jobs: jobs.results, total: count?.n || 0, page };
}
export async function bookmark(db: D1Database, id: string, save: boolean) {
  const job = await db
    .prepare("SELECT fingerprint FROM listings WHERE id=?")
    .bind(id)
    .first<{ fingerprint: string }>();
  if (!job) return false;
  if (save)
    await db
      .prepare("INSERT OR IGNORE INTO saved(fingerprint,added) VALUES(?,?)")
      .bind(job.fingerprint, Date.now())
      .run();
  else
    await db
      .prepare("DELETE FROM saved WHERE fingerprint=?")
      .bind(job.fingerprint)
      .run();
  return true;
}
