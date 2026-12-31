// Test setup for every file that needs a real Postgres (vitest.config.ts, "db" project and readMeter.test.ts).
// Each test FILE gets its own empty database, created here and dropped afterwards, so a file never sees rows, tables,
// locks or half-built schemas left by another file or by an earlier run (the cause of the "dirty database" and
// start-up timing failures). TEST_ACCOUNTS_DATABASE_URL still names the server; the files see their own database.
// Without the variable nothing happens and the DB tests skip as before. Never point it at a real database: it creates
// and drops databases named test_<random> on that server.
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { afterAll } from "vitest";

const base = process.env.TEST_DB_SERVER_URL ?? process.env.TEST_ACCOUNTS_DATABASE_URL;
if (base) {
  process.env.TEST_DB_SERVER_URL = base;                       // remember the server URL for the next file
  const u = new URL(base);
  const name = `test_${randomBytes(6).toString("hex")}`;
  const admin = postgres(base, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  u.pathname = `/${name}`;
  process.env.TEST_ACCOUNTS_DATABASE_URL = u.toString();
  afterAll(async () => {
    process.env.TEST_ACCOUNTS_DATABASE_URL = base;
    const a = postgres(base, { max: 1, onnotice: () => {} });
    try { await a.unsafe(`drop database if exists ${name} with (force)`); } finally { await a.end(); }
  }, 30_000);
}
