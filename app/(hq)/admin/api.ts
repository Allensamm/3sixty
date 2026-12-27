// Small client helpers shared by the admin CRM and the CV Studio.
export async function api<T = unknown>(path: string, init?: { json?: unknown }): Promise<T> {
  const r = await fetch("/api/hq/" + path, {
    method: init?.json !== undefined ? "POST" : "GET",
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : undefined,
    cache: "no-store",
  });
  const out = (await r.json().catch(() => ({}))) as { error?: string };
  if (r.status === 401) location.href = "/login?next=" + encodeURIComponent(location.pathname + location.search);
  if (!r.ok) throw new Error(out.error || "Request failed");
  return out as T;
}

export function ago(t: number) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
export function until(ms: number) {
  const h = Math.floor(ms / 3600_000), m = Math.floor((ms % 3600_000) / 60_000);
  return h >= 48 ? `${Math.floor(h / 24)}d` : h ? `${h}h ${m}m` : `${m}m`;
}
/** "Chrome on macOS" from a user-agent string. */
export function device(ua: string) {
  if (!ua) return "Unknown device";
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${b} on ${os}` : b;
}
export const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
export const fmt = (n: number) => Number(n || 0).toLocaleString("en-US");
export const TIER_LABEL: Record<string, string> = { hunter: "Launch", headhunter: "Orbit", executive: "Orbit" };
/** Opens a ready-to-edit draft in the admin's own email app. */
export const mailto = (m: { to: string; subject: string; body: string }) =>
  `mailto:${encodeURIComponent(m.to)}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body.replace(/\n/g, "\r\n"))}`;
