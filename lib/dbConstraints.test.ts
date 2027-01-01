import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as c from "./dbConstraints";

describe("owner-gated constraints (off until approved)", () => {
  it("is switched off and sends nothing", async () => {
    expect([c.ENABLE_JOB_STATUS_CHECK, c.ENABLE_SUBSCRIPTION_STATUS_CHECK, c.ENABLE_BOND_PRICE_WEEKS_WEEK_INDEX]).toEqual([false, false, false]);
    const sql = new Proxy(() => {}, { apply: () => { throw new Error("queried"); }, get: () => { throw new Error("queried"); } });
    await expect(c.ensureConstraints(sql as never)).resolves.toBeUndefined();
  });

  it("allows every job status the queue code writes", () => {
    const src = readFileSync(path.join(__dirname, "creditResearchDb.ts"), "utf8");
    const written = new Set<string>();
    for (const m of src.matchAll(/(?<![a-z_])status = '([a-z_]+)'|(?:then|else) '(queued|processing|done|failed)[a-z_]*'/g)) written.add(m[1] ?? m[2]);
    expect(written.size).toBeGreaterThan(0);
    for (const v of written) expect(c.JOB_STATUSES).toContain(v);
  });
});

const url = process.env.TEST_ACCOUNTS_DATABASE_URL;

// Real Postgres, throw-away database only.
describe.skipIf(!url)("owner-gated constraints on Postgres", () => {
  it("adds each rule once, NOT VALID, validates separately and can be undone", async () => {
    const { default: postgres } = await import("postgres");
    // Its own database: the other database tests build the real "app" tables in the shared one.
    const admin = postgres(url!, { onnotice: () => {} });
    await admin`drop database if exists constraints_test with (force)`;
    await admin`create database constraints_test`;
    const own = new URL(url!);
    own.pathname = "/constraints_test";
    const sql = postgres(own.toString(), { onnotice: () => {} });
    try {
      await sql`create schema if not exists app`;
      await sql`create table if not exists app.users (id serial primary key, subscription_status text)`;
      await sql`create table if not exists app.credit_research_jobs (isin text primary key, status text not null default 'queued')`;
      await sql`create table if not exists app.bond_price_weeks (isin text, week date)`;
      const on = { jobStatus: true, subscriptionStatus: true, weekIndex: true };
      await c.ensureConstraints(sql, on);
      await c.ensureConstraints(sql, on);
      const state = () => sql`select conname, convalidated from pg_constraint where conname in (${c.JOB_STATUS_CHECK.name}, ${c.SUBSCRIPTION_STATUS_CHECK.name}) order by conname`;
      expect((await state()).map((r) => r.convalidated)).toEqual([false, false]);
      await expect(sql`insert into app.credit_research_jobs (isin, status) values ('X', 'nonsense')`).rejects.toMatchObject({ code: "23514" });
      await expect(sql`insert into app.users (subscription_status) values ('nonsense')`).rejects.toMatchObject({ code: "23514" });
      await c.validateCheck(sql, c.JOB_STATUS_CHECK);
      await c.validateCheck(sql, c.SUBSCRIPTION_STATUS_CHECK);
      expect((await state()).map((r) => r.convalidated)).toEqual([true, true]);
      const [i] = await sql`select indisvalid from pg_index where indexrelid = to_regclass(${"app." + c.WEEK_INDEX})`;
      expect(i.indisvalid).toBe(true);
      await sql.unsafe(`alter table app.credit_research_jobs drop constraint ${c.JOB_STATUS_CHECK.name}`);
      await sql.unsafe(`alter table app.users drop constraint ${c.SUBSCRIPTION_STATUS_CHECK.name}`);
      await sql.unsafe(`drop index concurrently app.${c.WEEK_INDEX}`);
    } finally {
      await sql.end();
      await admin`drop database if exists constraints_test with (force)`;
      await admin.end();
    }
  }, 30_000);
});
