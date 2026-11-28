import { plausible } from "./intent";
const relay = "wss://jetstream1.us-east.bsky.network/subscribe";
export const validUri =
  /^at:\/\/did:(?:plc:[a-z2-7]{24}|web:[A-Za-z0-9.:%-]{1,200})\/app\.bsky\.feed\.post\/[a-zA-Z0-9._~-]{1,100}$/;
export function openPostStream(
  cursor: number | undefined,
  onPost: (clock: number, uri: string | null) => void,
) {
  const url = new URL(relay);
  url.searchParams.set("wantedCollections", "app.bsky.feed.post");
  if (cursor) url.searchParams.set("cursor", String(cursor));
  const socket = new WebSocket(url);
  socket.onmessage = (event) => {
    try {
      const delivery = JSON.parse(String(event.data));
      if (!Number.isSafeInteger(delivery.time_us)) return;
      const commit = delivery.commit;
      const text = commit?.record?.text;
      const uri =
        commit?.operation === "create" &&
        typeof text === "string" &&
        plausible(text)
          ? "at://" + delivery.did + "/app.bsky.feed.post/" + commit.rkey
          : "";
      onPost(delivery.time_us, validUri.test(uri) ? uri : null);
    } catch {
      /* Ignore non-post control records. */
    }
  };
  return socket;
}
