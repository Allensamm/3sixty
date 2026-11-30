import { INDEXNOW_KEY } from "@/lib/hq/indexnow";

// IndexNow ownership file. The key is public by design: it proves this site sent the ping.
export const dynamic = "force-static";
export function GET() {
  return new Response(INDEXNOW_KEY, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
