import type { Database } from "@/db/postgres";
import {
  supportedEvidence,
  plausible,
  assess,
  type Post,
  type Lead,
  type LeadFeed,
} from "./intent";
import { review } from "./advisor";
import { blueskyPosts, retention } from "./sources";

async function saveCandidates(db: Database, posts: Post[]) {
  const now = Date.now();
  const candidates = posts.filter(
    (p) =>
      p.posted >= now - retention &&
      p.posted <= now + 5 * 60_000 &&
      plausible(p.text),
  );
  if (!candidates.length) return 0;
  const known =
    await db`SELECT id FROM lead_reviews WHERE id=ANY(${candidates.map((p) => p.id)}::text[]) AND (reviewed_by_ai OR checked>${now - 86_400_000})`;
  const seen = new Set(known.map((r) => r.id));
  const pending = candidates
    .filter((p) => !seen.has(p.id))
    .sort(
      (a, b) =>
        Number(!!assess(b.text)) - Number(!!assess(a.text)) ||
        b.posted - a.posted,
    );
  let added = 0;
  // Small batches keep model latency and the response size bounded.
  for (let i = 0; i < pending.length; i += 8) {
    const batch = pending.slice(i, i + 8);
    const { advice, ai } = await review(batch);
    const records = batch.map((p, j) => ({
      id: p.id,
      posted: p.posted,
      doc: advice[j] ? { ...p, ...advice[j] } : null,
      ai: ai || !!advice[j]?.model,
    }));
    const rows =
      await db`INSERT INTO lead_reviews(id,posted,checked,seen,reviewed_by_ai,doc)
      SELECT id,posted,${now},${now},ai,doc FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS r(id text,posted bigint,ai boolean,doc jsonb)
      ON CONFLICT(id) DO UPDATE SET checked=EXCLUDED.checked,doc=EXCLUDED.doc,reviewed_by_ai=EXCLUDED.reviewed_by_ai,
      seen=CASE WHEN lead_reviews.doc IS NULL THEN EXCLUDED.seen ELSE lead_reviews.seen END
      WHERE NOT lead_reviews.reviewed_by_ai AND lead_reviews.checked<=${now - 86_400_000}
      RETURNING doc IS NOT NULL AS matched`;
    added += rows.filter((r) => r.matched).length;
  }
  return added;
}
export async function liveCandidates(db: Database, uris: string[]) {
  return saveCandidates(db, await blueskyPosts([...new Set(uris)]));
}
export async function scanLeads(db: Database) {
  const now = Date.now();
  await db`DELETE FROM lead_inbox WHERE queued<${now - retention}`;
  const queued =
    await db`SELECT id,doc FROM lead_inbox ORDER BY queued,id LIMIT 300`;
  const local: Post[] = queued.flatMap((r) => (r.doc ? [r.doc as Post] : []));
  const refs = queued.filter((r) => !r.doc).map((r) => String(r.id));
  const refBatches = Array.from(
    { length: Math.ceil(refs.length / 25) },
    (_, i) => refs.slice(i * 25, i * 25 + 25),
  );
  const pages = await Promise.allSettled(refBatches.map(blueskyPosts));
  const retry = new Set(
    pages.flatMap((r, i) => (r.status === "rejected" ? refBatches[i] : [])),
  );
  const posts = [
    ...local,
    ...pages.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
  ];
  const plausiblePosts = posts.filter(
    (p) =>
      p.posted >= now - retention &&
      p.posted <= now + 300000 &&
      plausible(p.text),
  );
  const processNow = plausiblePosts
    .sort((a, b) => b.posted - a.posted)
    .slice(0, 24);
  const deferred = new Set(plausiblePosts.slice(24).map((p) => p.id));
  const added = await saveCandidates(db, processNow);
  const processed = queued
    .map((r) => r.id as string)
    .filter((id) => !deferred.has(id) && !retry.has(id));
  if (processed.length)
    await db.transaction([
      db`INSERT INTO lead_reviews(id,posted,checked,seen,reviewed_by_ai,doc)
      SELECT id,${now},${now},${now},false,NULL FROM unnest(${processed}::text[]) AS ids(id) ON CONFLICT DO NOTHING`,
      db`DELETE FROM lead_inbox WHERE id=ANY(${processed}::text[])`,
    ]);
  await db`DELETE FROM lead_reviews WHERE posted<${now - retention}`;
  return { added, processed: processed.length, retrying: retry.size };
}
export async function leadFeed(db: Database): Promise<LeadFeed> {
  const [rows, checks] = await Promise.all([
    db`SELECT doc,seen FROM lead_reviews WHERE doc IS NOT NULL AND posted>=${Date.now() - retention} ORDER BY posted DESC,id LIMIT 200`,
    db`SELECT source,status,checked,inspected FROM lead_sources WHERE checked>0 ORDER BY source`,
  ]);
  return {
    leads: rows.flatMap((r) => {
      const lead = { ...r.doc, seen: r.seen } as Lead;
      if (lead.model)
        return supportedEvidence(lead.kind, lead.evidence) ? [lead] : [];
      const advice = assess(lead.text);
      return advice ? [{ ...lead, ...advice }] : [];
    }),
    checks: checks as LeadFeed["checks"],
  };
}
