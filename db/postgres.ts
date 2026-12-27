import postgres from "postgres";

/**
 * Supabase Postgres through postgres.js.
 *
 * DATABASE_URL should be Supabase's transaction pooler (port 6543) on Vercel:
 *   postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
 * The pooler does not keep prepared statements, so they are off.
 *
 * The exported API matches what the app was written against:
 *   db`SELECT ... ${value}`            tagged query, runs when awaited
 *   db.query("SELECT ... $1", [value]) raw text with positional parameters
 *   db.transaction([q1, q2, ...])      runs the queries in order in one transaction
 */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Client = postgres.Sql | postgres.TransactionSql;

// JS arrays become Postgres array literals; every array parameter in this app is cast (::text[]).
function param(v: unknown): unknown {
  if (v === undefined) return null;
  if (!Array.isArray(v)) return v;
  return "{" + v.map((x) => (x == null ? "NULL" : '"' + String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"')).join(",") + "}";
}

/**
 * JSON for a jsonb parameter, from text we didn't write. Postgres rejects the whole batch over one
 * null character or half an emoji (left behind when text is cut to length), so drop those.
 */
export const jsonText = (value: unknown) =>
  JSON.stringify(value, (_, v) => (typeof v === "string" ? v.replace(/[\0\p{Surrogate}]/gu, "") : v));

export class Query implements PromiseLike<Row[]> {
  constructor(
    private text: string,
    private params: unknown[],
    private pool: () => postgres.Sql,
  ) {}
  run(client: Client = this.pool()): Promise<Row[]> {
    return Promise.resolve(client.unsafe(this.text, this.params.map(param) as postgres.ParameterOrJSON<never>[])).then((r) => [...r] as Row[]);
  }
  then<A = Row[], B = never>(ok?: ((v: Row[]) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.run().then(ok, fail);
  }
}

const g = globalThis as unknown as { __3sixty_pg?: postgres.Sql };
function pool() {
  if (g.__3sixty_pg) return g.__3sixty_pg;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing database connection (DATABASE_URL)");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  g.__3sixty_pg = postgres(url, {
    ssl: local ? false : "require",
    prepare: false,
    // Serverless instances multiply quickly under load; a small pool per instance keeps the
    // total under Supabase's pooler client limit. Override with DATABASE_POOL_MAX.
    max: Number(process.env.DATABASE_POOL_MAX) || (process.env.VERCEL ? 3 : 5),
    max_pipeline: 1,
    idle_timeout: 20,
    connect_timeout: 15,
    query_timeout: 120,
    onnotice: () => {},
    // Counts and Unix-millisecond timestamps fit safely in a JS number.
    types: {
      bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      // The app sends JSON already serialized (JSON.stringify(...)::jsonb). Pass strings through
      // untouched; the driver's default would encode them a second time into a JSON string.
      json: {
        to: 114,
        from: [114, 3802],
        serialize: (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x)),
        parse: (x: string) => JSON.parse(x),
      },
    },
  });
  return g.__3sixty_pg;
}

function tagged(strings: TemplateStringsArray, ...values: unknown[]) {
  let text = strings[0];
  values.forEach((_, i) => (text += "$" + (i + 1) + strings[i + 1]));
  return new Query(text, values, pool);
}
const database = Object.assign(tagged, {
  query: (text: string, params: unknown[] = []) => new Query(text, params, pool),
  transaction: (queries: Query[]) =>
    pool().begin(async (tx) => {
      const out: Row[][] = [];
      for (const q of queries) out.push(await q.run(tx));
      return out;
    }) as Promise<Row[][]>,
});

export function getDatabase() {
  if (!process.env.DATABASE_URL) throw new Error("Missing database connection (DATABASE_URL)");
  return database;
}
export type Database = typeof database;
