import { openPostStream } from "../lib/leads/stream";

let cursor = 0,
  retry = 1000;
function connect() {
  const from = cursor
    ? Math.max(cursor - 1_000_000, Date.now() * 1000 - 60_000_000)
    : undefined;
  const socket = openPostStream(from, (time, uri) => {
    cursor = Math.max(cursor, time);
    if (uri) self.postMessage({ uri });
  });
  socket.onopen = () => {
    retry = 1000;
    self.postMessage({ state: "connected" });
  };
  socket.onerror = () => socket.close();
  socket.onclose = () => {
    self.postMessage({ state: "reconnecting" });
    setTimeout(connect, retry);
    retry = Math.min(30000, retry * 2);
  };
}
connect();
