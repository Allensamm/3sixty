import { getDatabase } from "@/db/postgres";
import {
  runScan,
  dashboard,
  listJobs,
  bookmark,
  recordJobOpen,
  listJobHistory,
} from "@/lib/scout/service";
import { leadFeed, liveCandidates, scanLeads } from "@/lib/leads/service";
import { validUri } from "@/lib/leads/stream";
import { currentUser, isAdmin, isCron } from "@/lib/hq/auth";
import type { Database } from "@/db/postgres";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
// The original scouting desk is private: scheduled jobs (CRON_SECRET) and admins only.
async function allowed(req: Request, db: Database) {
  return isCron(req) || isAdmin(await currentUser(db));
}
export async function GET(req: Request) {
  try {
    const url = new URL(req.url),
      route = url.pathname.split("/").pop(),
      db = getDatabase();
    if (!(await allowed(req, db))) return json({ error: "Unauthorized" }, 401);
    if (route === "leads") return json(await leadFeed(db));
    if (route === "dashboard") return json(await dashboard(db));
    if (route === "job-history")
      return json(await listJobHistory(db, url.searchParams));
    if (route === "jobs") return json(await listJobs(db, url.searchParams));
    return json({ error: "Unknown endpoint" }, 404);
  } catch (e) {
    console.error("Read failed", e);
    return json({ error: "The scouting database could not be read." }, 503);
  }
}
export async function POST(req: Request) {
  try {
    const url = new URL(req.url),
      origin = req.headers.get("origin"),
      db = getDatabase();
    if (!(await allowed(req, db))) return json({ error: "Unauthorized" }, 401);
    if (origin && origin !== url.origin)
      return json({ error: "Cross-origin update rejected" }, 403);
    const route = url.pathname.split("/").pop();
    if (route === "lead-scan") return json(await scanLeads(db));
    if (route === "lead-live") {
      const input = (await req.json().catch(() => null)) as {
        uris?: unknown;
      } | null;
      if (
        !Array.isArray(input?.uris) ||
        !input.uris.length ||
        input.uris.length > 25 ||
        !input.uris.every(
          (uri: unknown) => typeof uri === "string" && validUri.test(uri),
        )
      )
        return json({ error: "Invalid Bluesky posts" }, 400);
      return json({ added: await liveCandidates(db, input.uris) });
    }
    if (route === "scan") return json(await runScan(db));
    if (route === "open") {
      const input = await req.json().catch(() => null);
      if (
        !input ||
        typeof input !== "object" ||
        !("id" in input) ||
        typeof input.id !== "string" ||
        !input.id ||
        input.id.length > 2048
      )
        return json({ error: "Invalid job ID" }, 400);
      const result = await recordJobOpen(db, input.id);
      return result.found
        ? json({ moved: result.moved })
        : json({ error: "Listing unavailable" }, 404);
    }
    if (route === "save") {
      const v = (await req.json()) as { id?: string; save?: boolean };
      if (typeof v.id !== "string" || typeof v.save !== "boolean")
        return json({ error: "Invalid bookmark" }, 400);
      return (await bookmark(db, v.id, v.save))
        ? json({ saved: v.save })
        : json({ error: "Listing expired" }, 404);
    }
    return json({ error: "Unknown endpoint" }, 404);
  } catch (e) {
    console.error("Update failed", e);
    return json(
      {
        error:
          "The update could not be completed. Check scan history and retry.",
      },
      503,
    );
  }
}
