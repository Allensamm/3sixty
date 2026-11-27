import { env } from "cloudflare:workers";
import { runScan, dashboard, listJobs, bookmark } from "@/lib/scout/service";
export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
export async function GET(req: Request) {
  try {
    const url = new URL(req.url),
      route = url.pathname.split("/").pop(),
      db = env.DB;
    if (!db) throw new Error("Storage unavailable");
    if (route === "dashboard") return json(await dashboard(db));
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
      db = env.DB;
    if (origin && origin !== url.origin)
      return json({ error: "Cross-origin update rejected" }, 403);
    if (!db) throw new Error("Storage unavailable");
    const route = url.pathname.split("/").pop();
    if (route === "scan") return json(await runScan(db));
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
