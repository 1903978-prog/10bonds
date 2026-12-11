// 11 Dec 2026: the workers' shared memory stored every value as a JSON string, so the worker never read it back. Real, empty test Postgres:
// TEST_ACCOUNTS_DATABASE_URL=postgres://... npm test
import { describe, expect, it } from "vitest";

const url = process.env.TEST_ACCOUNTS_DATABASE_URL;

describe.skipIf(!url)("credit worker shared memory (real Postgres)", () => {
  it("stores an object, reads it back as the object, and reads rows written the old way as objects too", async () => {
    const { default: postgres } = await import("postgres");
    const admin = postgres(url!, { onnotice: () => {} });
    await admin`create schema if not exists app`;
    await admin.end();
    process.env.ACCOUNTS_DATABASE_URL = url;
    const db = await import("./creditResearchDb");
    const { accountsSql } = await import("./accounts");
    const s = await accountsSql();
    await db.creditResearchTablesReady();
    const site = { site: "acme.example", verifiedAt: "2026-12-11" };
    const fin = { issuer: "Acme", records: [{ parameter: "cet1Pct", value: 15.2 }] };
    expect(await db.kbPut({ "domain:kb-test": site, "fin:kb-test": fin })).toEqual({ saved: 2, rejected: [] });
    const types = await s<{ key: string; t: string }[]>`select key, jsonb_typeof(value) t from app.credit_worker_kb where key in ('domain:kb-test', 'fin:kb-test') order by key`;
    expect(types.map((r) => r.t)).toEqual(["object", "object"]);              // was "string"
    const got = await db.kbGet(["domain:kb-test", "fin:kb-test"]);
    expect(got["domain:kb-test"]).toEqual(site);
    expect((got["fin:kb-test"] as typeof fin).records[0].value).toBe(15.2);   // what the worker's kbPull reads

    // A row written before the fix (JSON text inside jsonb) is read as the object it contains; nothing stored is rewritten.
    await s`insert into app.credit_worker_kb (key, value) values ('domain:kb-old', to_jsonb(${JSON.stringify(site)}::text)) on conflict (key) do update set value = excluded.value`;
    expect((await s<{ t: string }[]>`select jsonb_typeof(value) t from app.credit_worker_kb where key = 'domain:kb-old'`)[0].t).toBe("string");
    expect((await db.kbGet(["domain:kb-old"]))["domain:kb-old"]).toEqual(site);
    await s`delete from app.credit_worker_kb where key in ('domain:kb-test', 'fin:kb-test', 'domain:kb-old')`;
  });
});
