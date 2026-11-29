import { readFile } from "node:fs/promises";
import postgres from "postgres";
// Use Supabase's direct connection or session pooler (port 5432) for migrations.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL (or DIRECT_URL) is required");
const sql = postgres(url, {
  ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : "require",
  prepare: false,
  max: 1,
  onnotice: () => {},
});
try {
  // postgres.sql holds the original private scouting desk, hq.sql the SaaS tables.
  for (const file of ["postgres.sql", "hq.sql"]) {
    const schema = await readFile(new URL("../db/" + file, import.meta.url), "utf8");
    const statements = schema
      .split(";")
      .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
      .filter(Boolean);
    await sql.begin(async (tx) => {
      for (const s of statements) await tx.unsafe(s);
    });
  }
  console.log("3sixty schema is ready on Supabase.");
} finally {
  await sql.end();
}
