// Mark an account's email as verified, for bootstrapping the first admin before email
// sending is set up. Requires database access, which is the trust anchor:
//   node --env-file=.env.local scripts/verify-email.mjs you@example.com
import postgres from "postgres";
const email = (process.argv[2] || "").trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) { console.error("Usage: node scripts/verify-email.mjs <email>"); process.exit(1); }
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
const sql = postgres(url, { ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : "require", prepare: false, max: 1 });
const rows = await sql`UPDATE hq_users SET email_verified=${Date.now()} WHERE lower(email)=${email} AND email_verified=0 RETURNING id, name, created`;
console.log(rows.length ? `Verified ${email} (account "${rows[0].name}", created ${new Date(Number(rows[0].created)).toISOString()}).` : `No unverified account found for ${email}.`);
await sql.end();
