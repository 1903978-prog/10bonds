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
    expect((await db.kbAll())["domain:batch-test"]).toEqual({ site: "x.example" });   // stored and read back as the object (#589)
    expect(db.kbEntryValid("domain:ok", { a: 1 })).toBe(true);
    expect(db.kbEntryValid("domain:ok", "text")).toBe(false);
    await s`delete from app.credit_worker_kb where key = 'domain:batch-test'`;
    await s`delete from app.credit_research_jobs`;
    await s`delete from app.credit_research_workers where worker_id in ('w-batch', 'w-other')`;   // a future last_seen left here would win the other tests' "newest worker"
  });
  it("31 Dec 2026: an expired lease on the last allowed attempt becomes failed; a restart gives back what a hard stop left; viewed bonds go first inside a level", async () => {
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
    await s`delete from app.credit_research_workers where worker_id in ('w-sweep', 'ghost', 'w-other')`;
    await s`insert into app.credit_research_workers (worker_id) values ('ghost'), ('w-other'), ('w-sweep') on conflict (worker_id) do nothing`;

    // 1. stuck 'processing': lease over and attempts used up -> failed (no claim could ever take it); a job with attempts left stays claimable
    await db.enqueueIsins(L.slice(0, 3), false, 1);
    await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'ghost', lease_until = now() - interval '1 hour', attempts = ${db.MAX_ATTEMPTS} where isin = ${L[0]}`;
    await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'ghost', lease_until = now() - interval '1 hour', attempts = 2 where isin = ${L[1]}`;
    await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'ghost', lease_until = now() + interval '1 hour', attempts = ${db.MAX_ATTEMPTS} where isin = ${L[2]}`;
    expect(await db.failExhaustedLeases()).toBe(1);
    const st = Object.fromEntries((await s<{ isin: string; status: string; last_error: string | null }[]>`select isin, status, last_error from app.credit_research_jobs`).map((r) => [r.isin, r]));
    expect(st[L[0]].status).toBe("failed");
    expect(st[L[0]].last_error).toMatch(/lease ran out/);
    expect(st[L[1]].status).toBe("processing");                                 // lease over, attempts left: handed out again by the claim
    expect(st[L[2]].status).toBe("processing");                                 // lease still running: untouched
    expect((await db.claimJobs("w-sweep", 5, 360)).map((j) => j.isin)).toEqual([L[1]]);
    expect(await db.retryFailed()).toBe(1);                                      // Admin "retry failed" gives the swept job a fresh start

    // 2. orphans of a hard stop: held by this worker, still 'claimed', not touched since before the process started
    await s`delete from app.credit_research_jobs`;
    await db.enqueueIsins(L, false, 1);
    const old = new Date(Date.now() - 3 * 3600_000);
    await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'w-sweep', stage = 'claimed', claimed_at = ${old}, lease_until = now() + interval '5 hours', attempts = 1, updated_at = ${old} where isin in (${L[0]}, ${L[1]})`;
    await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'w-sweep', stage = 'collecting', lease_until = now() + interval '10 minutes', attempts = 1, updated_at = now() where isin = ${L[2]}`;   // working now
    await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'w-other', stage = 'claimed', lease_until = now() + interval '5 hours', attempts = 1, updated_at = ${old} where isin = ${L[3]}`;       // someone else's
    expect(await db.releaseOrphans("w-sweep", Date.now() - 60_000)).toBe(2);
    const after = Object.fromEntries((await s<{ isin: string; status: string; attempts: number }[]>`select isin, status, attempts from app.credit_research_jobs`).map((r) => [r.isin, r]));
    expect([after[L[0]], after[L[1]]].every((r) => r.status === "queued" && r.attempts === 0)).toBe(true);
    expect(after[L[2]].status).toBe("processing");
    expect(after[L[3]].status).toBe("processing");
    // an in-flight job whose DB stage is still 'claimed' (batch write not yet burst) but whose heartbeat reached the new process (updated_at after the start) is left alone
    await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'w-sweep', stage = 'claimed', attempts = 1, updated_at = now() where isin = ${L[4]}`;
    expect(await db.releaseOrphans("w-sweep", Date.now() - 60_000)).toBe(0);
    expect((await s<{ status: string }[]>`select status from app.credit_research_jobs where isin = ${L[4]}`)[0].status).toBe("processing");
    // a job that keeps killing the site: 2 free releases, then each release keeps its attempt until it fails (never handed out for ever)
    const seq: string[] = [];
    for (let k = 0; k < 8; k++) {
      await s`update app.credit_research_jobs set status = 'processing', claimed_by = 'w-sweep', stage = 'claimed', lease_until = now() + interval '5 hours', attempts = attempts + 1, updated_at = ${old} where isin = ${L[0]} and status <> 'failed'`;
      await db.releaseOrphans("w-sweep", Date.now() - 60_000);
      const [x] = await s<{ status: string; attempts: number; last_error: string | null }[]>`select status, attempts, last_error from app.credit_research_jobs where isin = ${L[0]}`;
      seq.push(`${x.status}:${x.attempts}:${x.last_error}`);
      if (x.status === "failed") break;
    }
    // L[0] was already released once above (#1), so: #2 free, then every release keeps its attempt
    expect(seq.slice(0, 4)).toEqual(["queued:0:orphan release #2", "queued:1:orphan release #3", "queued:2:orphan release #4", "queued:3:orphan release #5"]);
    expect(seq[seq.length - 1]).toMatch(/^failed:5:/);

    // 3. inside one level the most viewed bond goes first (before: only an exact tie in a continuous score reached this, which never happens)
    await s`delete from app.credit_research_jobs`;
    await db.enqueueIsins(L.slice(0, 3), false, 1);
    await s`update app.credit_research_jobs set created_at = now() - interval '2 hours' where isin = ${L[0]}`;                       // oldest, never viewed
    await s`update app.credit_research_jobs set created_at = now() - interval '1 hour', exposure_count = 7 where isin = ${L[1]}`;    // most viewed
    await s`update app.credit_research_jobs set created_at = now() - interval '30 minutes', exposure_count = 3, account_exposed = true where isin = ${L[2]}`; // viewed from an account
    expect((await db.claimJobs("w-sweep", 3, 360)).map((j) => j.isin)).toEqual([L[2], L[1], L[0]]);
    await s`delete from app.credit_research_jobs`;
    await db.enqueueIsins(L.slice(0, 2), false, 3);
    await db.enqueueIsins(L.slice(2, 3), false, 0);
    await s`update app.credit_research_jobs set created_at = now() - interval '25 hours' where isin = ${L[0]}`;                       // a P3 job aged 25 h overtakes a brand-new P0 (aging still works)
    expect((await db.claimJobs("w-sweep", 1, 360)).map((j) => j.isin)).toEqual([L[0]]);
    await s`delete from app.credit_research_jobs`;
    await s`delete from app.credit_research_workers where worker_id in ('w-sweep', 'ghost', 'w-other')`;
  });
});
