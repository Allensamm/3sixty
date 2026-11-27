import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

export const listings = sqliteTable(
  "listings",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    title: text("title").notNull(),
    company: text("company").notNull(),
    location: text("location").notNull(),
    regions: text("regions").notNull(),
    tags: text("tags").notNull(),
    detail: text("detail").notNull(),
    url: text("url").notNull(),
    apply: text("apply").notNull(),
    rate: text("rate").notNull(),
    kind: text("kind").notNull(),
    score: integer("score").notNull(),
    posted: integer("posted").notNull(),
    seen: integer("seen").notNull(),
    updated: integer("updated").notNull(),
    expires: integer("expires").notNull(),
    fingerprint: text("fingerprint").notNull(),
  },
  (t) => [
    index("listing_posted").on(t.posted),
    index("listing_fingerprint").on(t.fingerprint),
  ],
);
export const scans = sqliteTable("scans", {
  id: text("id").primaryKey(),
  started: integer("started").notNull(),
  finished: integer("finished"),
  status: text("status").notNull(),
  inspected: integer("inspected").default(0).notNull(),
  added: integer("added").default(0).notNull(),
  reports: text("reports").default("[]").notNull(),
});
export const sources = sqliteTable("source_state", {
  id: text("id").primaryKey(),
  checked: integer("checked").notNull(),
  success: integer("success").notNull(),
  next: integer("next").notNull(),
  cursor: text("cursor").notNull(),
  report: text("report").notNull(),
});
export const saved = sqliteTable("saved", {
  fingerprint: text("fingerprint").primaryKey(),
  added: integer("added").notNull(),
});
