// Ping IndexNow with every URL in the live sitemap. Run after deploying new or changed pages:
//   node scripts/indexnow.mjs https://your-domain.com
import fs from "node:fs";

const site = (process.argv[2] || process.env.SITE_URL || "").replace(/\/$/, "");
if (!/^https:\/\//.test(site)) { console.error("Usage: node scripts/indexnow.mjs https://your-domain.com"); process.exit(1); }
const key = fs.readFileSync(new URL("../lib/hq/indexnow.ts", import.meta.url), "utf8").match(/"([0-9a-f]{32})"/)[1];

const xml = await (await fetch(site + "/sitemap.xml")).text();
const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
const r = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(site).host, key, keyLocation: site + "/indexnow.txt", urlList: urls }),
});
console.log(`IndexNow: ${r.status} ${r.statusText} for ${urls.length} URLs`);
