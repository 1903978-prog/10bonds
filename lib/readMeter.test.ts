import { describe, it, expect, beforeEach } from "vitest";
import { labelOf, sizeOf, noteRead, readSummary, resetReadMeterForTests, metered } from "./readMeter";

describe("read meter (pure)", () => {
  beforeEach(() => resetReadMeterForTests());
  it("labels a query by its fixed text only (values are parameters, never in the label)", () => {
    const tag = (s: TemplateStringsArray, ..._v: unknown[]) => labelOf(s);
    expect(tag`select *  from public_bonds\n where isin = ${"XS123"} and x = ${42}`).toBe("select * from public_bonds where isin = $ and x = $");
  });
  it("estimates the size of a result and keeps an hourly ledger, newest first", () => {
    expect(sizeOf([{ a: "abc", b: 12, c: null }, { a: "de", b: 1 }])).toEqual({ rows: 2, bytes: 3 + 2 + 2 + 1 });
    const h = Date.UTC(2026, 11, 13, 10, 5);
    noteRead("bonds", "q1", [{ a: "x".repeat(2_000_000) }], h);
    noteRead("bonds", "q2", [{ a: "y" }], h);
    noteRead("accounts", "q3", [], h + 3_600_000);
    const s = readSummary();
    expect(s[0].hour).toBe("2026-12-13T11:00Z"); expect(s[1].hour).toBe("2026-12-13T10:00Z");
    expect(s[1].top[0]).toEqual({ query: "bonds | q1", calls: 1, rows: 1, mb: 2 });
  });
});

// Runs only with TEST_ACCOUNTS_DATABASE_URL (a disposable Postgres): the wrapped client behaves exactly like the plain one.
const url = process.env.TEST_ACCOUNTS_DATABASE_URL;
describe.skipIf(!url)("read meter on a real postgres client", () => {
  it("counts awaited queries once; fragments, helpers, unsafe and transactions work unchanged and are not run twice", async () => {
    resetReadMeterForTests();
    const { default: postgres } = await import("postgres");
    const plain = postgres(url!, { onnotice: () => {}, max: 2 });
    const sql = metered(plain, "test");
    await plain`create temp table if not exists rm_t (id int, name text)`.catch(() => {});
    await sql`drop table if exists rm_probe`; await sql`create table rm_probe (id int, name text)`;
    await sql`insert into rm_probe ${sql([{ id: 1, name: "alpha" }, { id: 2, name: "beta" }], "id", "name")}`;
    const cond = sql`where id > ${0}`;   // a fragment: never awaited on its own
    const rows = await sql`select ${sql(["id", "name"])} from rm_probe ${cond} order by id`;
    expect(rows.map((r) => r.name)).toEqual(["alpha", "beta"]);
    expect((await sql.unsafe("select count(*)::int c from rm_probe"))[0].c).toBe(2);
    await sql.begin(async (tx) => { await tx`update rm_probe set name = 'gamma' where id = 2`; });
    const [{ n }] = await sql`select count(*)::int n from rm_probe where name = ${"gamma"}`;
    expect(n).toBe(1);
    const top = readSummary(20)[0].top;
    const sel = top.find((t) => t.query.startsWith("test | select $ from rm_probe $ order by id"));
    expect(sel).toMatchObject({ calls: 1, rows: 2 });
    expect(top.some((t) => t.query.includes("where id >"))).toBe(false);   // the fragment was not run or counted alone
    await sql`drop table rm_probe`; await plain.end();
  });
});
