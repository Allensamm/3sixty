import { neon, types } from "@neondatabase/serverless";

// Counts and Unix millisecond timestamps in this schema fit safely in a JS number.
types.setTypeParser(20, Number);

export function getDatabase() {
  if (!process.env.DATABASE_URL)
    throw new Error("Missing production database connection");
  return neon(process.env.DATABASE_URL);
}

export type Database = ReturnType<typeof getDatabase>;
