/* eslint-disable @typescript-eslint/no-explicit-any -- untyped JSON from third-party APIs */
import { jsonText, type Database } from "@/db/postgres";
import { clean } from "@/lib/scout/model";
import registry from "./companies.json";
import type { Role } from "./types";

type Row = Record<string, any>;
type Board = { id: string; name: string; ats: string; slug: string };
type RoleInput = Omit<Role, "seen" | "updated" | "open" | "company_id">;

const hour = 3_600_000;
const REFRESH = 6 * hour,
  RETRY = 12 * hour;
const UA = "3sixty/2.0 (career page discovery; +https://3sixty.app)";

// Open job feeds that complement employer boards with remote roles across many companies.
const feeds: Board[] = [
  { id: "feed:remotive", name: "Remotive", ats: "feed", slug: "remotive" },
  { id: "feed:remoteok", name: "Remote OK", ats: "feed", slug: "remoteok" },
  { id: "feed:arbeitnow", name: "Arbeitnow", ats: "feed", slug: "arbeitnow" },
  { id: "feed:jobicy", name: "Jobicy", ats: "feed", slug: "jobicy" },
];
export const boards: Board[] = [
  ...(registry as [string, string, string][]).map(([name, ats, slug]) => ({
    id: ats + ":" + slug,
    name,
    ats,
    slug,
  })),
  ...feeds,
];

async function read(url: string): Promise<any> {
  const r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": UA },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
const list = (v: unknown): Row[] => (Array.isArray(v) ? v : []);
const stamp = (v: unknown) => {
  if (!v) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? (n < 1e11 ? n * 1000 : n) : Date.parse(String(v)) || 0;
};
const link = (v: unknown) => {
  try {
    const u = new URL(String(v));
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
};
const remoteRe = /\bremote\b|anywhere|worldwide|work from home|distributed/i;
const emailRe =
  /(?:email|send|apply|submit)[^@\n]{0,60}?(?:cv|resume|résumé|application|portfolio|to|at|via)[^@\n]{0,25}?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i;
const pay = (min: unknown, max: unknown, cur: unknown, unit = "") => {
  const v = [min, max].filter((x) => Number(x) > 0).map((x) => Number(x).toLocaleString("en-US"));
  return v.length ? `${cur || ""} ${[...new Set(v)].join("–")}${unit ? " / " + unit : ""}`.trim() : "";
};

function role(b: Board, r: Partial<RoleInput> & { id: string | number; title: string; url: string }): RoleInput | null {
  const title = clean(r.title),
    url = link(r.url);
  if (!title || !url) return null;
  const detail = clean(clean(r.detail)).slice(0, 1600);
  const location = clean(r.location) || "Not specified";
  return {
    id: b.id + ":" + r.id,
    company: clean(r.company) || b.name,
    title,
    location,
    remote: !!r.remote || remoteRe.test(location),
    department: clean(r.department),
    kind: clean(r.kind),
    url,
    apply_url: link(r.apply_url) || url,
    detail,
    contact_email: r.contact_email || emailRe.exec(detail)?.[1]?.toLowerCase() || null,
    salary: clean(r.salary),
    posted: stamp(r.posted),
  };
}

async function pull(b: Board): Promise<RoleInput[]> {
  const out: (RoleInput | null)[] = [];
  if (b.ats === "greenhouse") {
    const d = await read(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs?content=true`);
    for (const j of list(d.jobs))
      out.push(role(b, {
        id: j.id, title: j.title, url: j.absolute_url, location: j.location?.name,
        department: list(j.departments).map((x) => x.name).join(", "),
        detail: j.content, posted: j.first_published || j.updated_at,
      }));
  } else if (b.ats === "ashby") {
    const d = await read(`https://api.ashbyhq.com/posting-api/job-board/${b.slug}?includeCompensation=true`);
    for (const j of list(d.jobs).filter((j) => j.isListed !== false))
      out.push(role(b, {
        id: j.id, title: j.title, url: j.jobUrl, apply_url: j.applyUrl,
        location: [j.location, ...list(j.secondaryLocations).map((l) => l.location)].filter(Boolean).slice(0, 4).join(" · "),
        remote: j.isRemote === true || j.workplaceType === "Remote",
        department: [j.department, j.team].filter(Boolean).join(" · "),
        kind: j.employmentType, detail: j.descriptionPlain, posted: j.publishedAt,
        salary: j.compensation?.scrapeableCompensationSalarySummary || j.compensation?.compensationTierSummary,
      }));
  } else if (b.ats === "lever") {
    const d = await read(`https://api.lever.co/v0/postings/${b.slug}?mode=json`);
    for (const j of list(d))
      out.push(role(b, {
        id: j.id, title: j.text, url: j.hostedUrl, apply_url: j.applyUrl,
        location: j.categories?.allLocations?.join(" · ") || j.categories?.location,
        remote: j.workplaceType === "remote", department: j.categories?.team,
        kind: j.categories?.commitment, detail: j.descriptionPlain, posted: j.createdAt,
        salary: pay(j.salaryRange?.min, j.salaryRange?.max, j.salaryRange?.currency, j.salaryRange?.interval),
      }));
  } else if (b.ats === "workable") {
    const d = await read(`https://apply.workable.com/api/v1/widget/accounts/${b.slug}`);
    for (const j of list(d.jobs))
      out.push(role(b, {
        id: j.shortcode, title: j.title, url: j.url || j.shortlink, apply_url: j.application_url,
        location: [j.city, j.state, j.country].filter(Boolean).join(", "),
        remote: j.telecommuting === true, department: j.department,
        kind: j.employment_type, posted: j.published_on || j.created_at,
      }));
  } else if (b.ats === "smartrecruiters") {
    for (let offset = 0; offset < 1000; offset += 100) {
      const d = await read(`https://api.smartrecruiters.com/v1/companies/${b.slug}/postings?limit=100&offset=${offset}`);
      for (const j of list(d.content))
        out.push(role(b, {
          id: j.id, title: j.name, company: j.company?.name,
          url: `https://jobs.smartrecruiters.com/${encodeURIComponent(j.company?.identifier || b.slug)}/${j.id}`,
          location: j.location?.fullLocation, remote: j.location?.remote === true,
          department: j.department?.label || j.function?.label,
          kind: j.typeOfEmployment?.label, posted: j.releasedDate,
        }));
      if (offset + 100 >= (d.totalFound ?? 0)) break;
    }
  } else if (b.ats === "recruitee") {
    const d = await read(`https://${b.slug}.recruitee.com/api/offers/`);
    for (const j of list(d.offers))
      out.push(role(b, {
        id: j.id, title: j.title, company: j.company_name, url: j.careers_url, apply_url: j.careers_apply_url,
        location: j.location || [j.city, j.country].filter(Boolean).join(", "), remote: j.remote === true,
        department: j.department, kind: j.employment_type_code,
        detail: [j.description, j.requirements].filter(Boolean).join(" "), posted: j.published_at || j.created_at,
      }));
  } else if (b.ats === "personio") {
    const r = await fetch(`https://${b.slug}.jobs.personio.de/xml`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const xml = await r.text();
    const tag = (s: string, t: string) => (s.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    for (const m of xml.matchAll(/<position>([\s\S]*?)<\/position>/g)) {
      const p = m[1], id = tag(p, "id");
      out.push(role(b, {
        id, title: tag(p, "name"), url: `https://${b.slug}.jobs.personio.de/job/${id}`,
        location: tag(p, "office"), department: tag(p, "department"), kind: tag(p, "employmentType"),
        detail: [...p.matchAll(/<value>([\s\S]*?)<\/value>/g)].map((v) => v[1].replace(/<!\[CDATA\[|\]\]>/g, "")).join(" "),
        posted: stamp(tag(p, "createdAt")),
      }));
    }
  } else if (b.ats === "breezy") {
    const d = await read(`https://${b.slug}.breezy.hr/json`);
    for (const j of list(d))
      out.push(role(b, {
        id: j.id, title: j.name, company: j.company?.name, url: j.url,
        location: j.location?.name, remote: j.location?.is_remote === true,
        department: j.department, kind: j.type?.name, posted: j.published_date,
      }));
  } else if (b.ats === "bamboohr") {
    const d = await read(`https://${b.slug}.bamboohr.com/careers/list`);
    for (const j of list(d.result))
      out.push(role(b, {
        id: j.id, title: j.jobOpeningName, url: `https://${b.slug}.bamboohr.com/careers/${j.id}`,
        location: [j.location?.city, j.location?.state, j.atsLocation?.country].filter(Boolean).join(", "),
        remote: j.isRemote === true || j.locationType === "1", department: j.departmentLabel, kind: j.employmentStatusLabel,
      }));
  } else if (b.slug === "remotive") {
    const d = await read("https://remotive.com/api/remote-jobs");
    for (const j of list(d.jobs))
      out.push(role(b, {
        id: j.id, title: j.title, company: j.company_name, url: j.url, remote: true,
        location: j.candidate_required_location || "Remote", department: j.category,
        kind: j.job_type?.replaceAll("_", " "), detail: j.description,
        posted: j.publication_date, salary: j.salary,
      }));
  } else if (b.slug === "remoteok") {
    for (const j of list(await read("https://remoteok.com/api")).filter((j) => j.id && j.url))
      out.push(role(b, {
        id: j.id, title: j.position, company: j.company, url: j.url, apply_url: j.apply_url,
        remote: true, location: j.location || "Remote", detail: j.description,
        department: list(j.tags).slice(0, 3).join(", "), posted: j.epoch,
        salary: pay(j.salary_min, j.salary_max, "USD", "yr"),
      }));
  } else if (b.slug === "arbeitnow") {
    for (const page of [1, 2, 3]) {
      const d = await read(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
      for (const j of list(d.data))
        out.push(role(b, {
          id: j.slug, title: j.title, company: j.company_name, url: j.url,
          location: j.location, remote: j.remote === true, detail: j.description,
          kind: list(j.job_types).join(", "), posted: j.created_at,
        }));
      if (!d.links?.next) break;
    }
  } else if (b.slug === "jobicy") {
    const d = await read("https://jobicy.com/api/v2/remote-jobs?count=100");
    for (const j of list(d.jobs))
      out.push(role(b, {
        id: j.id, title: j.jobTitle, company: j.companyName, url: j.url, remote: true,
        location: j.jobGeo || "Remote", department: list(j.jobIndustry).join(", "),
        kind: list(j.jobType).join(", "), detail: j.jobDescription || j.jobExcerpt, posted: j.pubDate,
        salary: pay(j.annualSalaryMin, j.annualSalaryMax, j.salaryCurrency, "yr"),
      }));
  }
  const unique = new Map<string, RoleInput>();
  for (const r of out) if (r) unique.set(r.id, r);
  return [...unique.values()];
}

const upsert = `INSERT INTO hq_roles SELECT * FROM jsonb_populate_recordset(NULL::hq_roles, $1::jsonb)
  ON CONFLICT (id) DO UPDATE SET company=EXCLUDED.company,title=EXCLUDED.title,location=EXCLUDED.location,
  remote=EXCLUDED.remote,department=EXCLUDED.department,kind=EXCLUDED.kind,url=EXCLUDED.url,apply_url=EXCLUDED.apply_url,
  detail=EXCLUDED.detail,contact_email=EXCLUDED.contact_email,salary=EXCLUDED.salary,posted=EXCLUDED.posted,
  updated=EXCLUDED.updated,open=true
  RETURNING (xmax = 0) AS inserted`;

export async function seedCompanies(db: Database) {
  await db.query(
    `INSERT INTO hq_companies(id,name,ats,slug) SELECT id,name,ats,slug FROM jsonb_to_recordset($1::jsonb)
     AS b(id text,name text,ats text,slug text) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name`,
    [JSON.stringify(boards)],
  );
}

/**
 * Scan due career boards concurrently until the time budget runs out.
 * Boards are refreshed every six hours, so repeated calls spread the load.
 */
export async function discover(
  db: Database,
  { budgetMs = 230_000, limit = boards.length, concurrency = 32, force = false } = {},
) {
  const started = Date.now(),
    runId = crypto.randomUUID();
  await seedCompanies(db);
  const due = (await db`SELECT id,name,ats,slug FROM hq_companies
    WHERE ${force} OR next<=${started} ORDER BY next, id LIMIT ${limit}`) as Board[];
  const known = new Set(boards.map((b) => b.id));
  const queue = due.filter((b) => known.has(b.id));
  if (!queue.length) return { id: null, boards: 0, failed: 0, roles: 0, added: 0, waiting: true };
  await db`INSERT INTO hq_discovery_runs(id,started) VALUES(${runId},${started})`;
  let ok = 0, failed = 0, seen = 0, added = 0;
  async function work() {
    for (let b = queue.shift(); b; b = queue.shift()) {
      if (Date.now() - started > budgetMs) return;
      const now = Date.now();
      try {
        const rows = (await pull(b)).map((r) => ({
          ...r, company_id: b.id, seen: now, updated: now, open: true,
        }));
        const writes = [];
        for (let i = 0; i < rows.length; i += 250)
          writes.push(db.query(upsert, [jsonText(rows.slice(i, i + 250))]));
        writes.push(db`UPDATE hq_roles SET open=false WHERE company_id=${b.id} AND open AND updated<${now}`);
        writes.push(db`UPDATE hq_companies SET checked=${now},next=${now + REFRESH},status='ok',roles=${rows.length},note='' WHERE id=${b.id}`);
        const results = await db.transaction(writes);
        for (let i = 0; i < results.length - 2; i++)
          added += (results[i] as { inserted: boolean }[]).filter((r) => r.inserted).length;
        seen += rows.length;
        ok++;
      } catch (e) {
        failed++;
        const note = e instanceof Error ? e.message.slice(0, 160) : "Board unavailable";
        await db`UPDATE hq_companies SET checked=${now},next=${now + RETRY},status='error',note=${note} WHERE id=${b.id}`;
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, work));
  await db.transaction([
    db`UPDATE hq_discovery_runs SET finished=${Date.now()},boards=${ok},failed=${failed},roles=${seen},added=${added} WHERE id=${runId}`,
    // Closed roles are kept for two weeks so application history still resolves them.
    db`DELETE FROM hq_roles WHERE NOT open AND updated<${started - 14 * 24 * hour}`,
    db`DELETE FROM hq_discovery_runs WHERE started<${started - 30 * 24 * hour}`,
  ]);
  return { id: runId, boards: ok, failed, roles: seen, added, waiting: false };
}

export async function discoveryStats(db: Database) {
  const [c] = await db`SELECT
    (SELECT COUNT(*) FROM hq_companies WHERE status='ok') AS live_boards,
    (SELECT COUNT(*) FROM hq_companies) AS boards,
    (SELECT COUNT(*) FROM hq_roles WHERE open) AS open_roles,
    (SELECT COUNT(*) FROM hq_roles WHERE open AND seen>${Date.now() - 24 * hour}) AS new_today,
    (SELECT MAX(checked) FROM hq_companies) AS last_check`;
  return c as { live_boards: number; boards: number; open_roles: number; new_today: number; last_check: number | null };
}
