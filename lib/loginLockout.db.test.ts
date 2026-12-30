import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The account-wide sign-in lock lives in the database (columns on app.users), so it survives a restart. Needs a real Postgres (TEST_ACCOUNTS_DATABASE_URL).
const url = process.env.TEST_ACCOUNTS_DATABASE_URL;

describe.skipIf(!url)("sign-in lock in the database", () => {
  let sql: Awaited<ReturnType<typeof import("./accounts").accountsSql>>;
  let lock: typeof import("./loginLockout");
  let userId = 0;
  const email = `lock-${Date.now()}@test.local`;

  beforeAll(async () => {
    const { default: postgres } = await import("postgres");
    const admin = postgres(url!, { onnotice: () => {} });
    await admin`create schema if not exists app`;
    await admin.end();
    process.env.ACCOUNTS_DATABASE_URL = url;
    const accounts = await import("./accounts");
    sql = await accounts.accountsSql();
    lock = await import("./loginLockout");
    const u = await accounts.createUser(email, `lock${Date.now() % 1_000_000}`, "hash", "t");
    if (typeof u === "string") throw new Error(u);
    userId = u.id;
  });
  afterAll(async () => { await sql`delete from app.users where id = ${userId}`; });

  const count = async () => (await sql<{ c: number; w: Date | null }[]>`select login_fail_count c, login_fail_window_start w from app.users where id = ${userId}`)[0];
  const reset = () => sql`update app.users set login_fail_count = 0, login_fail_window_start = null where id = ${userId}`;

  it("a new account starts unlocked with a count of 0", async () => {
    expect((await count()).c).toBe(0);
    expect(await lock.isLocked(userId)).toBe(false);
  });

  it("20 parallel wrong tries are counted exactly 20 and lock the account", async () => {
    await reset();
    await Promise.all(Array.from({ length: 20 }, () => lock.recordFailure(userId)));
    expect((await count()).c).toBe(20);
    expect(await lock.isLocked(userId)).toBe(true);
  });

  it("19 are not enough", async () => {
    await reset();
    for (let i = 0; i < 19; i++) await lock.recordFailure(userId);
    expect(await lock.isLocked(userId)).toBe(false);
    await lock.recordFailure(userId);
    expect(await lock.isLocked(userId)).toBe(true);
  });

  it("survives a restart (fresh load of the modules)", async () => {
    await reset();
    for (let i = 0; i < 20; i++) await lock.recordFailure(userId);
    vi.resetModules();
    const again = await import("./loginLockout");
    expect(again).not.toBe(lock);
    expect(await again.isLocked(userId)).toBe(true);
  });

  it("the window ends after 15 minutes: no longer locked, and the next failure starts a new window at 1", async () => {
    await reset();
    for (let i = 0; i < 20; i++) await lock.recordFailure(userId);
    await sql`update app.users set login_fail_window_start = now() - interval '16 minutes' where id = ${userId}`;
    expect(await lock.isLocked(userId)).toBe(false);
    await lock.recordFailure(userId);
    const r = await count();
    expect(r.c).toBe(1);
    expect(Date.now() - new Date(r.w!).getTime()).toBeLessThan(60_000);
  });

  it("a failure inside the window does not move the window start", async () => {
    await reset();
    await lock.recordFailure(userId);
    const first = (await count()).w!.getTime();
    await new Promise((r) => setTimeout(r, 30));
    await lock.recordFailure(userId);
    expect((await count()).w!.getTime()).toBe(first);
  });

  it("a correct password (or a reset by e-mail link) clears the count", async () => {
    await reset();
    for (let i = 0; i < 20; i++) await lock.recordFailure(userId);
    await lock.clearFailures(userId);
    expect((await count()).c).toBe(0);
    expect(await lock.isLocked(userId)).toBe(false);
  });

  it("an e-mail that is not an account writes nothing and is never locked", async () => {
    const before = (await sql<{ n: number }[]>`select count(*)::int n from app.users`)[0].n;
    // No row exists for this id: the update touches nothing and the check answers "not locked".
    await lock.recordFailure(987654321);
    await lock.clearFailures(987654321);
    expect(await lock.isLocked(987654321)).toBe(false);
    expect((await sql<{ n: number }[]>`select count(*)::int n from app.users`)[0].n).toBe(before);
  });
});

describe("database trouble never locks anybody out and never throws", () => {
  it("isLocked says false and the others stay quiet when the database fails", async () => {
    vi.resetModules();
    vi.doMock("./accounts", () => ({ accountsSql: async () => { throw new Error("db down"); } }));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const l = await import("./loginLockout");
    expect(await l.isLocked(1)).toBe(false);
    await expect(l.recordFailure(1)).resolves.toBeUndefined();
    await expect(l.clearFailures(1)).resolves.toBeUndefined();
    quiet.mockRestore();
    vi.doUnmock("./accounts");
  });
});
