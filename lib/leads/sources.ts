import type { Post } from "./intent";
import { validUri } from "./stream";
export const retention = 14 * 86_400_000;
async function read<T>(url: URL): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: { "User-Agent": "3sixty public lead scout/1.0" },
  });
  if (!response.ok) throw new Error("Source returned " + response.status);
  return response.json();
}
export async function blueskyPosts(uris: string[]) {
  if (!uris.length) return [];
  if (uris.length > 25 || !uris.every((uri) => validUri.test(uri)))
    throw new Error("Invalid Bluesky post reference");
  const url = new URL(
    "https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts",
  );
  for (const uri of uris) url.searchParams.append("uris", uri);
  type View = {
    uri: string;
    author: { handle: string; labels?: unknown[] };
    record: { text: string; createdAt: string };
    labels?: unknown[];
  };
  const data = await read<{ posts: View[] }>(url);
  return data.posts
    .filter(
      (p) =>
        uris.includes(p.uri) &&
        !p.labels?.length &&
        !p.author.labels?.length &&
        typeof p.record.text === "string",
    )
    .map((p): Post => {
      const [did, , rkey] = p.uri.slice(5).split("/");
      return {
        id: p.uri,
        source: "Bluesky",
        author: "@" + p.author.handle,
        url:
          "https://bsky.app/profile/" +
          encodeURIComponent(did) +
          "/post/" +
          encodeURIComponent(rkey),
        posted: Date.parse(p.record.createdAt),
        text: p.record.text,
      };
    });
}
