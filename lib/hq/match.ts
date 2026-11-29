import type { Profile, Role } from "./types";

const STOP = new Set([
  "a", "an", "and", "the", "of", "for", "to", "in", "at", "on", "with", "or", "&", "-", "i", "ii", "iii", "iv",
  "senior", "sr", "junior", "jr", "lead", "staff", "principal", "head", "chief", "intern", "associate",
  "remote", "hybrid", "contract", "contractor", "freelance", "part", "time", "full", "level",
]);
// Common synonyms so "Frontend Developer" matches "Front-End Engineer".
const SYN: Record<string, string> = {
  developer: "engineer", dev: "engineer", programmer: "engineer", swe: "engineer",
  frontend: "front", "front-end": "front", backend: "back", "back-end": "back",
  fullstack: "full-stack", "full-stack": "fullstack", ux: "ux", ui: "ui", ml: "machine-learning",
  mgr: "manager", "sales-development": "sdr", sdr: "sdr", bdr: "sdr", rep: "representative",
};
export function tokens(s: string) {
  return s
    .toLowerCase()
    .replace(/full[\s-]?stack/g, "fullstack")
    .replace(/front[\s-]?end/g, "frontend")
    .replace(/back[\s-]?end/g, "backend")
    .replace(/machine learning/g, "ml")
    .split(/[^a-z0-9+#.]+/)
    .map((t) => t.replace(/\.$/, ""))
    .filter((t) => t && !STOP.has(t))
    .map((t) => SYN[t] ?? t);
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const level: Record<Profile["seniority"], number> = { entry: 0, mid: 1, senior: 2, lead: 3, executive: 4 };
function roleLevel(title: string) {
  if (/\b(intern|internship|graduate|junior|jr\.?|entry|trainee|apprentice)\b/i.test(title)) return 0;
  if (/\b(chief|vp|vice president|director|head of|cxo|cto|cfo|coo|ceo|cmo)\b/i.test(title)) return 4;
  if (/\b(staff|principal|lead|manager|architect)\b/i.test(title)) return 3;
  if (/\b(senior|sr\.?|iii|expert)\b/i.test(title)) return 2;
  return 1;
}

/** SQL ILIKE patterns that shortlist roles whose titles could match the profile. */
export function titlePatterns(p: Profile) {
  const out = new Set<string>();
  for (const t of p.targetTitles.slice(0, 8)) {
    const words = tokens(t).filter((w) => w.length > 1);
    if (!words.length) continue;
    const raw = t.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w));
    if (raw.length >= 2) out.add("%" + raw.slice(-2).join("%") + "%");
    // The most specific word on its own catches reworded titles ("Designer, Product").
    const specific = raw.filter((w) => !["manager", "engineer", "developer", "specialist", "analyst", "officer", "assistant", "representative", "executive", "coordinator"].includes(w));
    for (const w of specific.slice(0, 2)) if (w.length >= 4) out.add("%" + w + "%");
    if (raw.length === 1) out.add("%" + raw[0] + "%");
  }
  return [...out].slice(0, 24);
}

export function score(p: Profile, r: Role, now = Date.now()): { score: number; reasons: string[] } | null {
  const title = r.title;
  const rt = new Set(tokens(title));
  let best = 0,
    bestTitle = "";
  p.targetTitles.slice(0, 8).forEach((t, i) => {
    const tt = tokens(t);
    if (!tt.length) return;
    const hit = tt.filter((w) => rt.has(w)).length / tt.length;
    const phrase = title.toLowerCase().includes(t.toLowerCase()) ? 1 : 0;
    const v = Math.max(hit, phrase) * (1 - i * 0.04);
    if (v > best) [best, bestTitle] = [v, t];
  });
  if (best < 0.5) return null;
  const reasons: string[] = [];
  let total = best * 52;
  reasons.push(best >= 0.95 ? `Title matches your target “${bestTitle}”` : `Close to your target “${bestTitle}”`);

  const text = (title + " " + r.department + " " + r.detail).toLowerCase();
  const hits = p.skills.filter((s) => s.length > 1 && new RegExp("(?:^|[^a-z0-9+#.])" + esc(s.toLowerCase()) + "(?![a-z0-9+#])").test(text));
  total += Math.min(1, hits.length / 6) * 26;
  if (hits.length) reasons.push(`Uses ${hits.slice(0, 4).join(", ")}${hits.length > 4 ? ` +${hits.length - 4} more of your skills` : ""}`);

  const where = r.location.toLowerCase();
  const local = p.locations.find((l) => l.length > 1 && where.includes(l.toLowerCase()));
  if (r.remote && (p.workMode === "remote" || p.workMode === "any")) {
    total += 12;
    reasons.push("Remote-friendly");
  } else if (local) {
    total += 12;
    reasons.push(`Based in ${local}`);
  } else if (p.workMode === "remote" && !r.remote) total -= 14;
  else if (p.locations.length && !r.remote) total -= 8;

  const gap = Math.abs(level[p.seniority] - roleLevel(title));
  if (gap === 0) {
    total += 6;
    reasons.push("Right seniority for you");
  } else if (gap === 1) total += 2;
  else total -= 14;

  if (r.posted && now - r.posted < 7 * 86_400_000) {
    total += 4;
    reasons.push("Posted this week");
  }
  if (r.salary) reasons.push(r.salary);
  return { score: Math.max(0, Math.min(99, Math.round(total))), reasons };
}

/**
 * The strict "100% fit" test used once a user is application-ready (CV + cover letter).
 * Every check must pass; the reasons list one line per check.
 */
export function perfectFit(p: Profile, r: Role, now = Date.now()): { ok: true; reasons: string[] } | { ok: false; failed: string } {
  const reasons: string[] = [];
  // 1. Title: the posting is one of their target titles (all words, or the exact phrase).
  const rt = new Set(tokens(r.title));
  const target = p.targetTitles.slice(0, 8).find((t) => {
    const tt = tokens(t);
    return tt.length > 0 && (r.title.toLowerCase().includes(t.toLowerCase()) || tt.every((w) => rt.has(w)));
  });
  if (!target) return { ok: false, failed: "title" };
  reasons.push(`Exactly your target role: ${target}`);
  // 2. Seniority: their level, or one step below. Never a stretch above it.
  const mine = level[p.seniority], theirs = roleLevel(r.title);
  if (theirs > mine || mine - theirs > 1) return { ok: false, failed: "seniority" };
  reasons.push("Right seniority for your experience");
  // 3. Where: remote when they want remote, otherwise in one of their locations.
  const where = r.location.toLowerCase();
  const local = p.locations.find((l) => l.length > 1 && where.includes(l.toLowerCase()));
  if (p.workMode === "remote" && !r.remote) return { ok: false, failed: "location" };
  if (!r.remote && !local && p.workMode !== "any") return { ok: false, failed: "location" };
  if (!r.remote && !local && p.locations.length) return { ok: false, failed: "location" };
  reasons.push(r.remote ? "Remote, as you want" : `Based in ${local ?? r.location}`);
  // 4. Skills: at least three of theirs appear in the posting (all of them if they list fewer).
  const text = (r.title + " " + r.department + " " + r.detail).toLowerCase();
  const hits = p.skills.filter((s) => s.length > 1 && new RegExp("(?:^|[^a-z0-9+#.])" + esc(s.toLowerCase()) + "(?![a-z0-9+#])").test(text));
  if (hits.length < Math.min(3, Math.max(1, p.skills.length))) return { ok: false, failed: "skills" };
  reasons.push(`Asks for your skills: ${hits.slice(0, 5).join(", ")}${hits.length > 5 ? ` +${hits.length - 5} more` : ""}`);
  // 5. Fresh: posted in the last 30 days.
  if (r.posted && now - r.posted > 30 * 86_400_000) return { ok: false, failed: "age" };
  if (r.salary) reasons.push(r.salary);
  return { ok: true, reasons };
}
