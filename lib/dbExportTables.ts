// Every table of the accounts schema "app", plus the public bond copy, each as a CSV file. Read only.
import postgres from "postgres";
import { retryOnConnection } from "./dbRetry";
import { accountsUrl, cleanPgUrl } from "./pgUrl";
import { csvLine, PRIVATE_COLUMN, PRIVATE_KEY, PRIVATE_TABLE_COLUMNS, type ExportFile } from "./dbExport";

type Sql = ReturnType<typeof postgres>;

async function* schemaFiles(sql: Sql, schema: string): AsyncGenerator<ExportFile> {
  const cols = await sql<{ t: string; c: string }[]>`
    select c.table_name as t, c.column_name as c from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = ${schema} order by c.table_name, c.ordinal_position`;
  const tables = new Map<string, string[]>();
  for (const r of cols) {
    if (!tables.has(r.t)) tables.set(r.t, []);
    if (!PRIVATE_COLUMN.test(r.c) && !PRIVATE_TABLE_COLUMNS[`${schema}.${r.t}`]?.includes(r.c)) tables.get(r.t)!.push(r.c);
  }
  for (const [table, columns] of tables) {
    yield {
      name: `${schema}.${table}.csv`,
      chunks: async function* () {
        yield "\uFEFF" + csvLine(columns);
        const open = columns.includes("key") ? sql`where "key"::text !~* ${PRIVATE_KEY.source}` : sql``;
        // Plain FETCH statements, not the library's cursor iterator: that one ends quietly when the connection drops, which would
        // leave a table cut short in a zip that looks complete. A dropped connection makes the next FETCH fail instead.
        await sql`declare export_rows no scroll cursor for select ${sql(columns)} from ${sql(`${schema}.${table}`)} ${open}`;
        for (;;) {
          const rows = await sql`fetch 500 from export_rows`;
          if (!rows.length) break;
          yield rows.map((r) => csvLine(columns.map((c) => r[c]))).join("");
        }
        await sql`close export_rows`;
      },
    };
  }
}

export async function* databaseFiles(env: NodeJS.ProcessEnv = process.env): AsyncGenerator<ExportFile> {
  const accounts = env.ACCOUNTS_DATABASE_URL;
  if (!accounts) throw new Error("Accounts are not connected.");
  const open = (url: string) => postgres(url, { ssl: url.includes("localhost") ? false : "require", max: 1, prepare: false, onnotice: () => {} });
  const sources: [string, string][] = [["app", accountsUrl(accounts, env.DATABASE_URL)]];
  if (env.DATABASE_URL) sources.push(["public", cleanPgUrl(env.DATABASE_URL)]);
  yield { name: "README.txt", chunks: async function* () { yield `10BONDS database, ${new Date().toISOString()}\r\nOne CSV file per table. Passwords, two-step codes, access tokens, secret settings and promo codes are left out, so this is a data copy, not a restore file.\r\n`; } };
  for (const [schema, url] of sources) {
    const sql = open(url);
    try {
      // one snapshot per database, so linked tables agree with each other; a download stuck between reads is cut off by the database
      await retryOnConnection(() => sql`begin isolation level repeatable read read only`, "export");
      await sql`set local idle_in_transaction_session_timeout = '5min'`;
      yield* schemaFiles(sql, schema);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
}
