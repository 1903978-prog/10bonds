import { beforeAll, describe, expect, it, vi } from "vitest";

// Multi-step writes are all-or-nothing (10B-W0101-10). A trigger makes the second write fail; the first must be rolled back. Needs a real Postgres.
const url = process.env.TEST_ACCOUNTS_DATABASE_URL;

describe.skipIf(!url)("multi-step writes roll back together", () => {
  let sql: Awaited<ReturnType<typeof import("./accounts").accountsSql>>;
  let accounts: typeof import("./accounts");
  let risk: typeof import("./riskPremium/store");

  /** Fails every `op` on `table` while `work` runs. */
  async function failing(table: string, op: "insert" | "delete", work: () => Promise<unknown>) {
    await sql.unsafe(`create or replace function public.w10_boom() returns trigger language plpgsql as $$ begin raise exception 'w10 boom'; end $$`);
    await sql.unsafe(`create trigger w10_boom before ${op} on ${table} for each row execute function public.w10_boom()`);
    try { await expect(work()).rejects.toThrow("w10 boom"); }
    finally { await sql.unsafe(`drop trigger w10_boom on ${table}`); }
  }
  const count = async (q: string) => Number((await sql.unsafe(`select count(*) n from ${q}`))[0].n);

  beforeAll(async () => {
    const { default: postgres } = await import("postgres");
    const admin = postgres(url!, { onnotice: () => {} });
    await admin`create schema if not exists app`;
    await admin.end();
    process.env.ACCOUNTS_DATABASE_URL = url;
    vi.resetModules();
    accounts = await import("./accounts");
    sql = await accounts.accountsSql();
    risk = await import("./riskPremium/store");
    await risk.riskTablesReady();
  }, 60_000);

  it("erasing activity keeps the events when removing the search counts fails", async () => {
    const u = await accounts.createUser("w10@test.local", "w10user", "hash", "t");
    if (typeof u === "string") throw new Error(u);
    await sql`insert into app.visitors (visitor_id) values ('w10')`;
    await sql`insert into app.events (visitor_id, user_id, kind) values ('w10', ${u.id}, 'click')`;
    await sql`insert into app.search_usage (user_id, kind) values (${u.id}, 'single')`;
    await failing("app.search_usage", "delete", () => accounts.eraseActivity(u.id));
    expect(await count(`app.events where user_id = ${u.id}`)).toBe(1);
    expect(await accounts.eraseActivity(u.id)).toEqual({ events: 1, searches: 1 });
  });

  it("forgetting a visitor keeps the events when removing the visitor fails", async () => {
    await sql`insert into app.visitors (visitor_id) values ('w10v')`;
    await sql`insert into app.events (visitor_id, kind) values ('w10v', 'click')`;
    await failing("app.visitors", "delete", () => accounts.forgetVisitor("w10v"));
    expect(await count(`app.events where visitor_id = 'w10v'`)).toBe(1);
  });

  it("a risk setting is not saved without its audit row", async () => {
    await risk.setWeight(1, "first", "a@test.local");
    await failing("app.risk_premium_audit", "insert", () => risk.setWeight(2, "second", "a@test.local"));
    expect(await risk.getWeight()).toBe(1);
    await failing("app.risk_premium_audit", "insert", () => risk.deactivateActive("off", "a@test.local"));
    expect(await count(`app.risk_premium_versions where status = 'active'`)).toBe(1);
    await failing("app.risk_premium_audit", "insert", () => risk.addReview("XS0000000000", "approved", "n", null, "a@test.local"));
    expect(await count(`app.risk_spread_reviews`)).toBe(0);
  });

  it("two coherence saves at once get different version numbers", async () => {
    const { DEFAULT_POLICY } = await import("./coherence");
    const v = await Promise.all([risk.saveCoherencePolicy(DEFAULT_POLICY, "x", "a@test.local"), risk.saveCoherencePolicy(DEFAULT_POLICY, "y", "a@test.local")]);
    expect([...v].sort()).toEqual([1, 2]);
  });
});
