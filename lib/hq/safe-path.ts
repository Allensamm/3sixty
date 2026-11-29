/** Same-site relative path only. Blocks //evil.com, /\evil.com and anything with a scheme. */
export function safePath(next: unknown, fallback = "/jobs") {
  return typeof next === "string" && /^\/(?![/\\])[^\s\\]*$/.test(next) && next.length < 500 ? next : fallback;
}
