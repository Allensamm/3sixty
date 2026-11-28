import type { RawJob } from "./model";
type Row = Record<string, any>;
export type Slice = { jobs: RawJob[]; cursor: string; note: string };
export type Adapter = {
  id: string;
  name: string;
  area: string;
  scope: string;
  url: string;
  interval: number;
  pull: (cursor: string) => Promise<Slice>;
};
const quarter = 15 * 60_000,
  hour = 4 * quarter;
export class ApiError extends Error {
  constructor(
    message: string,
    public retry = 0,
  ) {
    super(message);
  }
}
async function read(url: URL | string): Promise<any> {
  const response = await fetch(String(url), {
    headers: {
      Accept: "application/json",
      "User-Agent": "3sixty/1.0 (private job scouting dashboard)",
    },
    signal: AbortSignal.timeout(18000),
  });
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    const delay = retry
      ? /^\d+$/.test(retry)
        ? Number(retry) * 1000
        : Date.parse(retry) - Date.now()
      : 0;
    throw new ApiError(
      "Directory returned HTTP " + response.status,
      Number.isFinite(delay) ? Math.max(0, delay) : 0,
    );
  }
  return response.json();
}
function rows(value: unknown): Row[] {
  if (!Array.isArray(value))
    throw new Error("Directory returned an unexpected response format");
  return value;
}
function pay(low: unknown, high: unknown, currency: unknown, unit?: string) {
  const amounts = [low, high]
    .filter((x) => Number(x) > 0)
    .map((x) => Number(x).toLocaleString("en-US"));
  return amounts.length
    ? [String(currency || ""), [...new Set(amounts)].join("–")]
        .filter(Boolean)
        .join(" ") + (unit ? " / " + unit : "")
    : "";
}
const wrap = (
  jobs: RawJob[],
  note = "Full public feed",
  cursor = "",
): Slice => ({ jobs, note, cursor });
function api(base: string, params: Record<string, string | number>) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, String(value));
  return url;
}
const freelancer: Adapter = {
  id: "freelancer",
  name: "Freelancer",
  area: "Global projects",
  url: "https://www.freelancer.com/api",
  interval: quarter,
  scope:
    "Fresh Squarespace, AI website, website help and website-design skill searches, plus rotating older project pages.",
  async pull(cursor) {
    const offset = Number(cursor) || 60;
    const base = "https://www.freelancer.com/api/projects/0.1/projects/active/";
    const searches: Record<string, string | number>[] = [
      { "jobs[]": 17 },
      { query: "Squarespace" },
      { query: "AI website" },
      { query: "website help" },
      { query: "website redesign" },
      { "jobs[]": 17, offset },
    ];
    const jobs: RawJob[] = [];
    let next = 60;
    for (const query of searches) {
      const data = await read(
        api(base, {
          limit: 60,
          compact: "true",
          job_details: "true",
          full_description: "true",
          ...query,
        }),
      );
      const projects = rows(data.result?.projects);
      if (
        query.offset &&
        projects.length === 60 &&
        offset + 60 < (data.result.total_count ?? Infinity)
      )
        next = offset + 60;
      for (const p of projects) {
        if (p.deleted || p.nonpublic || p.status !== "active" || !p.seo_url)
          continue;
        jobs.push({
          id: p.id,
          title: p.title,
          detail: p.description || p.preview_description,
          location: p.location?.country?.name,
          kind: p.type === "hourly" ? "Hourly project" : "Fixed-price project",
          tags: p.jobs?.map((j: Row) => j.name),
          posted: p.submitdate,
          url: "https://www.freelancer.com/projects/" + p.seo_url,
          rate: pay(
            p.budget?.minimum,
            p.budget?.maximum,
            p.currency?.code,
            p.type === "hourly" ? "hr" : "",
          ),
        });
      }
    }
    return wrap(
      jobs,
      "5 fresh searches + project backfill at offset " + offset,
      String(next),
    );
  },
};
function arbeit(uk: boolean): Adapter {
  const host = uk ? "www.arbeitnow.co.uk" : "www.arbeitnow.com";
  return {
    id: uk ? "arbeit-uk" : "arbeit-de",
    name: uk ? "Arbeitnow UK" : "Arbeitnow",
    area: uk ? "United Kingdom" : "Germany & Europe",
    url: "https://" + host,
    interval: hour,
    scope:
      "Newest directory page and one rotating backfill page. Source updates hourly.",
    async pull(cursor) {
      const older = Math.max(2, Number(cursor) || 2);
      let next = 2;
      const jobs: RawJob[] = [];
      for (const page of [1, older]) {
        const data = await read(
          api("https://" + host + "/api/job-board-api", { page }),
        );
        for (const j of rows(data.data))
          jobs.push({
            id: j.slug,
            title: j.title,
            company: j.company_name,
            location: j.location,
            country: uk ? "United Kingdom" : "",
            kind: j.job_types?.join(", "),
            tags: j.tags,
            url: j.url,
            detail: j.description,
            posted: j.created_at,
          });
        if (!data.links?.next) break;
        if (page === older) next = older + 1;
      }
      return wrap(
        jobs,
        "Latest listings and backfill page " + older,
        String(next),
      );
    },
  };
}
const jobicy: Adapter = {
  id: "jobicy",
  name: "Jobicy",
  area: "International remote",
  interval: quarter,
  url: "https://jobicy.com",
  scope:
    "Latest 100 remote openings and a rolling cursor through the public seven-day feed.",
  async pull(cursor) {
    const base = "https://jobicy.com/api/jobs";
    const first = await read(api(base, { count: 100 }));
    let items = rows(first.jobs),
      next = first.nextCursor;
    const back = cursor || next;
    if (back) {
      const more = await read(api(base, { count: 100, cursor: back }));
      items = items.concat(rows(more.jobs));
      next = more.nextCursor;
    }
    return wrap(
      items.map((j) => ({
        id: j.id,
        title: j.jobTitle,
        company: j.companyName,
        location: j.jobGeo,
        tags: j.jobIndustry,
        kind: j.jobType?.join(", "),
        url: j.url,
        detail: j.jobDescription,
        posted: j.pubDate,
        rate: pay(j.annualSalaryMin, j.annualSalaryMax, j.salaryCurrency, "yr"),
      })),
      "Latest page and seven-day backfill",
      next || "",
    );
  },
};
const himalayas: Adapter = {
  id: "himalayas",
  name: "Himalayas",
  area: "International remote",
  interval: hour,
  url: "https://himalayas.app",
  scope:
    "Web design, Squarespace and frontend searches with rolling page depth. Hourly refresh.",
  async pull(cursor) {
    const terms = ["web design", "Squarespace", "frontend"];
    const page = Number(cursor) || 2;
    let more = false;
    const jobs: RawJob[] = [];
    for (const q of terms)
      for (const index of [1, page]) {
        const data = await read(
          api("https://himalayas.app/jobs/api/search", {
            q,
            page: index,
            sort: "recent",
          }),
        );
        const found = rows(data.jobs);
        for (const j of found)
          jobs.push({
            id: j.guid,
            title: j.title,
            company: j.companyName,
            location: j.locationRestrictions?.join(", ") || "Worldwide",
            tags: j.categories,
            kind: j.employmentType,
            posted: j.pubDate,
            expires: j.expiryDate,
            url: j.guid,
            apply: j.applicationLink,
            detail: j.description,
            rate: pay(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod),
          });
        if (!found.length) break;
        if (
          index === page &&
          (data.totalCount == null ||
            page * (data.limit || 20) < data.totalCount)
        )
          more = true;
      }
    return wrap(
      jobs,
      "Three recent searches and backfill page " + page,
      String(more ? page + 1 : 2),
    );
  },
};
const remoteok: Adapter = {
  id: "remoteok",
  name: "Remote OK",
  area: "International remote",
  interval: hour,
  url: "https://remoteok.com",
  scope: "Latest public remote jobs feed, refreshed hourly.",
  async pull() {
    return wrap(
      rows(await read("https://remoteok.com/api"))
        .filter((j) => j.id && j.url)
        .map((j) => ({
          id: j.id,
          title: j.position,
          company: j.company,
          location: j.location,
          detail: j.description,
          tags: j.tags,
          posted: j.epoch,
          url: j.url,
          kind: "Remote",
          apply: j.apply_url,
        })),
    );
  },
};
const remotive: Adapter = {
  id: "remotive",
  name: "Remotive",
  area: "International remote",
  interval: 6 * hour,
  url: "https://remotive.com",
  scope:
    "Full public feed every six hours. The provider delays public listings by 24 hours.",
  async pull() {
    const data = await read("https://remotive.com/api/remote-jobs");
    return wrap(
      rows(data.jobs).map((j) => ({
        id: j.id,
        title: j.title,
        company: j.company_name,
        location: j.candidate_required_location,
        detail: j.description,
        tags: j.tags,
        posted: j.publication_date,
        url: j.url,
        kind: j.job_type?.replaceAll("_", " "),
        rate: j.salary,
      })),
    );
  },
};
const jobtech: Adapter = {
  id: "jobtech",
  name: "Platsbanken",
  area: "Sweden & Europe",
  interval: quarter,
  url: "https://arbetsformedlingen.se/platsbanken/",
  scope:
    "Swedish public employment listings for webbdesigner, webbutvecklare and frontend.",
  async pull(cursor) {
    const offset = Number(cursor) || 100;
    const jobs: RawJob[] = [];
    let more = false;
    for (const q of ["webbdesigner", "webbutvecklare", "frontend"]) {
      for (const start of [0, offset]) {
        const d = await read(
          api("https://jobsearch.api.jobtechdev.se/search", {
            q,
            limit: 100,
            offset: start,
          }),
        );
        const found = rows(d.hits).filter((j) => !j.removed);
        for (const j of found)
          jobs.push({
            id: j.id,
            title: j.headline,
            company: j.employer?.name,
            location: [j.workplace_address?.municipality, "Sweden"]
              .filter(Boolean)
              .join(", "),
            tags: [j.occupation?.label || ""],
            detail: j.description?.text,
            kind: j.employment_type?.label,
            posted: j.publication_date,
            expires: j.application_deadline,
            url: j.webpage_url,
            apply: j.application_details?.url,
            contactEmail:
              j.application_details?.email ||
              j.application_contacts?.find((c: Row) => c.email)?.email,
            contactPhone:
              j.application_contacts?.find((c: Row) => c.telephone || c.mobile)
                ?.telephone ||
              j.application_contacts?.find((c: Row) => c.mobile)?.mobile,
          });
        if (
          (d.total?.value ?? found.length) <=
          (start === 0 ? offset : start + 100)
        )
          break;
        if (start) more = true;
      }
    }
    return wrap(
      jobs,
      "Three Swedish-language searches with rotating backfill",
      String(more ? offset + 100 : 100),
    );
  },
};
function board(
  id: string,
  name: string,
  ats: "greenhouse" | "ashby",
  slug: string,
  area: string,
): Adapter {
  const green = ats === "greenhouse";
  const url = green
    ? "https://boards-api.greenhouse.io/v1/boards/" +
      slug +
      "/jobs?content=true"
    : "https://api.ashbyhq.com/posting-api/job-board/" + slug;
  return {
    id,
    name,
    area,
    url: green
      ? "https://job-boards.greenhouse.io/" + slug
      : "https://jobs.ashbyhq.com/" + slug,
    interval: quarter,
    scope:
      "All listed roles on the employer’s public " +
      (green ? "Greenhouse" : "Ashby") +
      " board.",
    async pull() {
      const data = await read(url);
      return wrap(
        rows(data.jobs)
          .filter((j) => green || j.isListed === true)
          .map((j) =>
            green
              ? {
                  id: j.id,
                  title: j.title,
                  company: name,
                  location: j.location?.name,
                  url: j.absolute_url,
                  posted: j.first_published || j.updated_at,
                  detail: j.content,
                  tags: j.departments?.map((v: Row) => v.name),
                }
              : {
                  id: j.jobUrl,
                  title: j.title,
                  company: name,
                  location: j.location,
                  url: j.jobUrl,
                  apply: j.applyUrl,
                  posted: j.publishedAt,
                  detail: j.descriptionPlain,
                  kind: j.employmentType,
                  tags: [j.department || ""],
                },
          ),
      );
    },
  };
}
export const adapters = [
  freelancer,
  arbeit(false),
  arbeit(true),
  himalayas,
  jobicy,
  remoteok,
  remotive,
  jobtech,
  board(
    "squarespace",
    "Squarespace",
    "greenhouse",
    "squarespace",
    "US & Europe",
  ),
  board("airapps", "Air Apps", "ashby", "airapps", "US & Europe"),
  board("fsstudio", "FS Studio", "ashby", "fs-studio", "United States"),
];
