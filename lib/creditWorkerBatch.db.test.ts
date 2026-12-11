// Neon cost fix 1 (11 Dec 2026): the batch statements against a real, empty test Postgres. TEST_ACCOUNTS_DATABASE_URL=postgres://... npm test
import { describe, expect, it } from "vitest";

const url = process.env.TEST_ACCOUNTS_DATABASE_URL;
const L = ["XS1000000001", "XS1000000002", "XS1000000003", "XS1000000004", "XS1000000005"];

describe.skipIf(!url)("credit worker batch statements (real Postgres)", () => {
  it("claims a batch in priority order, leases it, gives unstarted jobs back without counting the attempt, writes the remembered worker row", async () => {
    const { default: postgres } = await import("postgres");
    const admin = postgres(url!, { onnotice: () => {} });
    await admin`create schema if not exists app`;
    await admin.end();
    process.env.ACCOUNTS_DATABASE_URL = url;
    const db = await import("./creditResearchDb");
    const { accountsSql } = await import("./accounts");
    const s = await accountsSql();
    await db.enqueueIsins([L[0]], false, 0);
    await s`delete from app.credit_research_jobs`;
    await s`delete from app.credit_research_workers where worker_id in ('w-batch', 'w-other')`;
    await db.enqueueIsins(L.slice(0, 3), false, 2);
    await db.enqueueIsins(L.slice(3), false, 0);                 // two urgent jobs (P0): they come first

    const got = await db.claimJobs("w-batch", 4, 360);
    expect(got.slice(0, 2).map((j) => j.isin).sort()).toEqual(L.slice(3));
    expect(got.slice(0, 2).every((j) => j.priority === 0)).toBe(true);
    expect(got).toHaveLength(4);
    const rows = await s<{ isin: string; status: string; claimed_by: string; mins: number; attempts: number }[]>`
      select isin, status, claimed_by, attempts, round(extract(epoch from lease_until - now()) / 60)::int mins from app.credit_research_jobs where status = 'processing'`;
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.claimed_by === "w-batch" && r.mins >= 358 && r.attempts === 1)).toBe(true);
    expect(await db.claimJobs("w-other", 10, 360)).toHaveLength(1);            // a leased batch is not handed to anyone else

    const back = got.slice(1).map((j) => j.isin);
    expect(await db.releaseJobs("w-other", back)).toBe(0);                     // only the holder can give jobs back
    expect(await db.releaseJobs("w-batch", back)).toBe(3);
    const after = await s<{ status: string; attempts: number; claimed_by: string | null }[]>`select status, attempts, claimed_by from app.credit_research_jobs where isin in ${s(back)}`;
    expect(after.every((r) => r.status === "queued" && r.attempts === 0 && r.claimed_by === null)).toBe(true);

    // The held job keeps the old heartbeat and is published by completeJob as before (the batch only delays the call).
    expect(await db.heartbeat("w-batch", got[0].isin, "extracting")).toBe(true);

    db.noteWorker("w-batch", { model: "qwen3:8b", host: "lenovo", isin: got[0].isin, stage: "extracting", version: "9" });
    await db.writeRememberedWorkers();
    const [w] = await s<{ current_isin: string; stage: string; version: string }[]>`select current_isin, stage, version from app.credit_research_workers where worker_id = 'w-batch'`;
    expect(w).toMatchObject({ current_isin: got[0].isin, stage: "extracting", version: "9" });
    // (review) an older memory (the old machine's stop flush) never overwrites a newer row written by the new machine
    await s`update app.credit_research_workers set stage = 'newer', last_seen = now() + interval '1 hour' where worker_id = 'w-batch'`;
    await db.writeRememberedWorkers();
    expect((await s<{ stage: string }[]>`select stage from app.credit_research_workers where worker_id = 'w-batch'`)[0].stage).toBe("newer");

    await db.kbPut({ "domain:batch-test": { site: "x.example" } });
    expect((await db.kbAll())["domain:batch-test"]).toEqual(JSON.stringify({ site: "x.example" }));   // existing behaviour: stored and read back as JSON text (the batcher matches it)
    expect(db.kbEntryValid("domain:ok", { a: 1 })).toBe(true);
    expect(db.kbEntryValid("domain:ok", "text")).toBe(false);
    await s`delete from app.credit_worker_kb where key = 'domain:batch-test'`;
    await s`delete from app.credit_research_jobs`;
    await s`delete from app.credit_research_workers where worker_id in ('w-batch', 'w-other')`;   // a future last_seen left here would win the other tests' "newest worker"
  });
});
