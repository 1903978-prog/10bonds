// Neon cost fix 1 (Livio, 11 Dec 2026): the credit worker's jobs, heartbeats, results and shared memory go through memory and reach the database in bursts.
// These tests drive the real batcher with a fake database that records every call, and check that a busy day wakes the database a few times, not all day.
import { describe, expect, it, vi } from "vitest";
vi.mock("./accounts", () => ({ accountsSql: async () => { throw new Error("no database in this test"); } }));
vi.mock("./creditAnalysisDb", () => ({ loadCreditAnalysis: async () => null }));
vi.mock("./bonds", () => ({ allBondIsinsForResearch: async () => [], loadBondsByIsin: async () => [] }));
import { createBatcher, BATCH_SIZE, BATCH_LEASE_MINUTES, MAX_PENDING_MS, MAX_WRITE_TRIES, ORPHAN_GRACE_MS, type Deps } from "./creditWorkerBatch";
import type { ResearchFacts } from "./creditScoring";

const isin = (i: number) => `XS${String(i).padStart(10, "0")}`;
const usage = { model: "qwen3:8b", ms: 1, tokensIn: 1, tokensOut: 1 };
const facts = (i: string) => ({ isin: i } as unknown as ResearchFacts);

function setup(queue = 1000) {
  let clock = Date.UTC(2026, 11, 10, 1, 0, 0);
  let next = 0;
  const calls: { fn: string; at: number; arg?: unknown }[] = [];
  const held = new Map<string, string>();                         // isin -> worker (the database's view)
  const published: string[] = [];
  const failed: string[] = [];
  const kbRows: Record<string, unknown> = { "domain:acme": { site: "acme.example" } };
  let breakWrites = false;
  const poison = new Set<string>();                               // results whose write always fails (a bad payload)
  const rec = (fn: string, arg?: unknown) => calls.push({ fn, at: clock, arg });
  const deps: Deps = {
    claimJobs: async (w, n, lease) => { rec("claimJobs", { n, lease }); const out = []; for (let k = 0; k < n && next < queue; k++, next++) { held.set(isin(next), w); out.push({ isin: isin(next), priority: 0, attempts: 1, leaseMinutes: 15 }); } return out; },
    releaseJobs: async (w, list) => { rec("releaseJobs", list); let n = 0; for (const i of list) if (held.get(i) === w) { held.delete(i); n++; } return n; },
    heartbeat: async (w, i) => { rec("heartbeat", i); return held.get(i) === w; },
    completeJob: async (w, f) => { rec("completeJob", f.isin); if (breakWrites) throw new Error("db down"); if (poison.has(f.isin)) throw new Error("constraint"); if (held.get(f.isin) !== w) return { ok: false, error: "job is not claimed by this worker", code: 409 }; held.delete(f.isin); published.push(f.isin); return { ok: true, duplicate: false, ir: [1, 2], br: [1, 2], status: "provisional" }; },
    failJob: async (w, i) => { rec("failJob", i); if (breakWrites) throw new Error("db down"); if (held.get(i) !== w) return false; held.delete(i); failed.push(i); return true; },
    kbAll: async () => { rec("kbAll"); return { ...kbRows }; },
    kbPut: async (e) => { rec("kbPut", Object.keys(e)); Object.assign(kbRows, e); return { saved: Object.keys(e).length, rejected: [] }; },
    writeWorkers: async () => { rec("writeWorkers"); },
    extras: async (list) => { rec("extras", list.length); return new Map(list.map((i) => [i, { known: { issuer: "Acme" }, hints: null, bond: null }])); },
    enrich: async (f) => f,
    now: () => clock,
  };
  return { poison, b: createBatcher(deps), calls, held, published, failed, kbRows, tick: (ms: number) => { clock += ms; }, now: () => clock, breakDb: (v: boolean) => { breakWrites = v; } };
}

/** Minutes (since start) in which the database was touched: a proxy for how often Neon is woken. */
const wakes = (calls: { at: number }[], start: number, idleMs = 5 * 60_000) => {
  let n = 0, last = -Infinity;
  for (const c of calls) { if (c.at - last > idleMs) n++; last = c.at; }
  return n;
};

describe("credit worker batches", () => {
  it("a full working day (16 h, a job every 4 minutes, heartbeats every 2 minutes, shared memory read and written per job) wakes the database a handful of times", async () => {
    const t = setup();
    const start = t.now();
    let done = 0;
    while (t.now() - start < 16 * 60 * 60_000) {
      const job = await t.b.next("w1");
      expect(job).not.toBeNull();
      expect(job!.known).toEqual({ issuer: "Acme" });            // what the claim route used to look up per job comes with the batch
      expect(await t.b.kbGet(["domain:acme", "fin:acme"])).toMatchObject({ "domain:acme": { site: "acme.example" } });
      for (let m = 0; m < 2; m++) { t.tick(2 * 60_000); expect(await t.b.beat("w1", job!.isin, "extracting")).toBe(true); }
      expect((await t.b.kbPut({ "fin:acme": { records: [done] } })).saved).toBe(1);
      expect(t.b.complete("w1", job!.isin, facts(job!.isin), usage)).toEqual({ ok: true, queued: true });
      done++;
    }
    await t.b.flush();
    expect(done).toBe(240);
    expect(t.published).toHaveLength(240);                         // every result published, none lost, none twice
    expect(new Set(t.published).size).toBe(240);
    expect(t.calls.filter((c) => c.fn === "heartbeat")).toHaveLength(0);       // 480 heartbeats, none in the database
    expect(t.calls.filter((c) => c.fn === "claimJobs")).toHaveLength(240 / BATCH_SIZE);
    expect(t.calls.filter((c) => c.fn === "kbAll")).toHaveLength(1);
    expect(t.kbRows["fin:acme"]).toEqual({ records: [239] });     // written as the object the worker sent, as the direct path did     // the newest shared-memory value reached the database
    expect(wakes(t.calls, start)).toBeLessThanOrEqual(240 / BATCH_SIZE + 1);  // was: awake the whole 16 hours
  });

  it("hands jobs out in the order the database chose, one per ask", async () => {
    const t = setup();
    const got = [];
    for (let k = 0; k < 3; k++) got.push((await t.b.next("w1"))!.isin);
    expect(got).toEqual([isin(0), isin(1), isin(2)]);
    expect(t.calls.filter((c) => c.fn === "claimJobs")).toEqual([expect.objectContaining({ arg: { n: BATCH_SIZE, lease: BATCH_LEASE_MINUTES } })]);
  });

  it("a job this server does not hold (claimed before a release) keeps the old database path, and is then held here", async () => {
    const t = setup();
    t.held.set("XS9999999999", "w1");
    expect(await t.b.beat("w1", "XS9999999999", "collecting")).toBe(true);
    expect(t.calls.filter((c) => c.fn === "heartbeat")).toHaveLength(1);
    expect(await t.b.beat("w1", "XS9999999999", "extracting")).toBe(true);
    expect(t.calls.filter((c) => c.fn === "heartbeat")).toHaveLength(1);     // now held in memory
    expect(t.b.complete("w1", "XS9999999999", facts("XS9999999999"), usage)).toEqual({ ok: true, queued: true });
    expect(t.b.complete("w1", "XS8888888888", facts("XS8888888888"), usage)).toBeNull();   // unknown here: the route publishes it directly
    expect(await t.b.beat("w2", "XS7777777777", "x")).toBe(false);           // nobody holds it: 409, the worker drops it
  });

  it("another worker cannot report on a job held for this one", async () => {
    const t = setup();
    const job = (await t.b.next("w1"))!;
    expect(t.b.complete("w2", job.isin, facts(job.isin), usage)).toBeNull();
    expect(t.b.fail("w2", job.isin, "x", {})).toBe(false);
  });

  it("a database error during a burst keeps the results for the next burst (nothing lost, nothing written twice)", async () => {
    const t = setup();
    const a = (await t.b.next("w1"))!, c = (await t.b.next("w1"))!;
    t.b.complete("w1", a.isin, facts(a.isin), usage);
    t.b.fail("w1", c.isin, "no sources", {});
    t.breakDb(true);
    await expect(t.b.flush()).rejects.toThrow("db down");
    expect(t.b.state().pending).toBe(2);
    t.breakDb(false);
    await t.b.flush();
    expect(t.published).toEqual([a.isin]);
    expect(t.failed).toEqual([c.isin]);
    expect(t.b.state().pending).toBe(0);
  });

  it("a result waits at most 3 hours (or 2 batches of results) before it is written", async () => {
    const t = setup();
    const a = (await t.b.next("w1"))!;
    t.b.complete("w1", a.isin, facts(a.isin), usage);
    t.tick(MAX_PENDING_MS + 1000);
    await t.b.next("w1");                                          // any ask after that triggers the write
    await t.b.flush();
    expect(t.published).toEqual([a.isin]);
  });

  it("a stop writes everything, gives unstarted jobs back to the queue and hands out nothing more", async () => {
    const t = setup();
    const a = (await t.b.next("w1"))!;
    t.b.complete("w1", a.isin, facts(a.isin), usage);
    const running = (await t.b.next("w1"))!;                      // in progress at the stop: the worker reports it to the next server
    await t.b.shutdown();
    expect(t.published).toEqual([a.isin]);
    const released = t.calls.find((c) => c.fn === "releaseJobs")!.arg as string[];
    expect(released).toHaveLength(BATCH_SIZE - 2);
    expect(released).not.toContain(running.isin);
    expect(await t.b.next("w1")).toBeNull();
    expect(t.b.state()).toMatchObject({ waiting: 0, pending: 0 });
  });

  it("a batch whose lease is about to run out is given back and a fresh one claimed", async () => {
    const t = setup();
    await t.b.next("w1");
    t.tick(BATCH_LEASE_MINUTES * 60_000 - 10 * 60_000);
    const j = (await t.b.next("w1"))!;
    expect(t.calls.filter((c) => c.fn === "releaseJobs")).toHaveLength(1);
    expect(t.calls.filter((c) => c.fn === "claimJobs")).toHaveLength(2);
    expect(j.isin).toBe(isin(BATCH_SIZE));
  });

  it("pausing gives the held batch back at once", async () => {
    const t = setup();
    await t.b.next("w1");
    expect(await t.b.releaseWaiting("w1")).toBe(BATCH_SIZE - 1);
    expect(t.b.state().waiting).toBe(0);
  });

  it("an empty queue answers no job", async () => {
    const t = setup(0);
    expect(await t.b.next("w1")).toBeNull();
  });

  it("shared memory refuses bad keys and non-objects exactly as before", async () => {
    const t = setup();
    expect(await t.b.kbPut({ "bad key": { a: 1 }, "domain:x": "text", "domain:ok": { site: "ok.example" } })).toEqual({ saved: 1, rejected: ["bad key", "domain:x"] });
    expect(await t.b.kbGet(["domain:ok", "nope"])).toEqual({ "domain:ok": { site: "ok.example" } });   // an object, as the database now returns it
    expect(t.kbRows["domain:ok"]).toBeUndefined();               // not yet in the database
    await t.b.flush();
    expect(t.kbRows["domain:ok"]).toEqual({ site: "ok.example" });
  });

  it("(review) one result that can never be written does not stop research: the next claim still works and the result is dropped after a few tries", async () => {
    const t = setup();
    const bad = (await t.b.next("w1"))!, good = (await t.b.next("w1"))!;
    t.poison.add(bad.isin);
    t.b.complete("w1", bad.isin, facts(bad.isin), usage);
    t.b.complete("w1", good.isin, facts(good.isin), usage);
    for (let k = 0; k < MAX_WRITE_TRIES - 1; k++) await expect(t.b.flush()).rejects.toThrow("constraint");
    expect(t.published).toEqual([]);
    await t.b.flush();                                             // the last try drops it and writes the one behind it
    expect(t.published).toEqual([good.isin]);
    expect(t.b.state().pending).toBe(0);
    const u = setup();
    const b2 = (await u.b.next("w1"))!;
    u.poison.add(b2.isin);
    u.b.complete("w1", b2.isin, facts(b2.isin), usage);
    for (let k = 1; k < BATCH_SIZE; k++) await u.b.next("w1");     // use up the batch
    expect(await u.b.next("w1")).not.toBeNull();                   // the burst's failed write did not block the claim
    expect(u.calls.filter((c) => c.fn === "claimJobs")).toHaveLength(2);
  });

  it("(review) while stopping, results go straight to the database path, and unstarted jobs are released before anything is written", async () => {
    const t = setup();
    const a = (await t.b.next("w1"))!;
    t.b.complete("w1", (await t.b.next("w1"))!.isin, facts(isin(1)), usage);
    await t.b.shutdown();
    const order = t.calls.filter((c) => c.fn === "releaseJobs" || c.fn === "completeJob").map((c) => c.fn);
    expect(order[0]).toBe("releaseJobs");
    expect(t.b.complete("w1", a.isin, facts(a.isin), usage)).toBeNull();
    expect(t.b.fail("w1", a.isin, "x", {})).toBe(false);
  });

  it("(review) two first reads of the shared memory at once read it once and keep a write made meanwhile", async () => {
    const t = setup();
    const [r1] = await Promise.all([t.b.kbGet(["domain:acme"]), t.b.kbPut({ "domain:new": { site: "n.example" } }), t.b.kbGet(["domain:acme"])]);
    expect(r1).toEqual({ "domain:acme": { site: "acme.example" } });
    expect(t.calls.filter((c) => c.fn === "kbAll")).toHaveLength(1);
    await t.b.flush();
    expect(t.kbRows["domain:new"]).toEqual({ site: "n.example" });
  });
});

describe("credit worker batches: jobs left behind by a hard stop of the site (31 Dec 2026)", () => {
  const mk = (age = 60_000) => {
    const calls: string[] = [];
    const timers: { ms: number; fn: () => void }[] = [];
    const clock = Date.UTC(2026, 11, 31, 9, 0, 0);
    let fail = false;
    const deps = {
      claimJobs: async (_w: string, n: number) => { calls.push("claimJobs"); return Array.from({ length: n }, (_, k) => ({ isin: isin(k), priority: 0, attempts: 1, leaseMinutes: 15 })); },
      releaseJobs: async () => 0,
      releaseOrphans: async (w: string, startedAt: number) => { calls.push(`orphans:${w}:${startedAt}`); if (fail) throw new Error("db"); return 3; },
      heartbeat: async () => true,
      completeJob: async () => ({ ok: true }) as never,
      failJob: async () => true,
      kbAll: async () => ({}), kbPut: async () => ({ saved: 0, rejected: [] }), writeWorkers: async () => {},
      extras: async (list: string[]) => new Map(list.map((i) => [i, { known: null, hints: null, bond: null }])),
      enrich: async (f: ResearchFacts) => f,
      now: () => clock,
      startedAt: clock - age,
      later: (ms: number, fn: () => void) => { timers.push({ ms, fn }); },
    } as unknown as Deps;
    return { calls, timers, b: createBatcher(deps), startedAt: clock - age, setFail: (v: boolean) => { fail = v; } };
  };
  it("gives back this worker's leftovers once, before its first batch, and not again for the next batches", async () => {
    const t = mk();
    for (let i = 0; i < BATCH_SIZE; i++) await t.b.next("w1");            // the whole first batch
    await t.b.next("w1");                                                 // a second batch
    expect(t.calls.filter((c) => c.startsWith("orphans"))).toEqual([`orphans:w1:${t.startedAt}`]);
    expect(t.calls.indexOf(`orphans:w1:${t.startedAt}`)).toBeLessThan(t.calls.indexOf("claimJobs"));
    await t.b.next("w2");                                                 // another worker gets its own sweep
    expect(t.calls.filter((c) => c.startsWith("orphans"))).toHaveLength(2);
  });
  it("a failed sweep never stops the claim and is tried again at the next batch", async () => {
    const t = mk(); t.setFail(true);
    expect((await t.b.next("w1"))?.isin).toBe(isin(0));
    t.setFail(false);
    for (let i = 1; i < BATCH_SIZE; i++) await t.b.next("w1");
    await t.b.next("w1");
    expect(t.calls.filter((c) => c.startsWith("orphans"))).toHaveLength(2);
  });
  it("never sweeps inside the grace window after the start (an old blue-green process may still hold its batch); sweeps once the grace is over, and only once", async () => {
    const t = mk(5_000);                                                  // the site started 5 s ago
    expect((await t.b.next("w1"))?.isin).toBe(isin(0));                  // the claim itself is not delayed
    expect(t.calls.filter((c) => c.startsWith("orphans"))).toEqual([]);
    expect(t.timers).toHaveLength(1);
    expect(t.timers[0].ms).toBe(ORPHAN_GRACE_MS - 5_000);
    t.timers[0].fn(); await new Promise((r) => setTimeout(r, 0));
    expect(t.calls.filter((c) => c.startsWith("orphans"))).toEqual([`orphans:w1:${t.startedAt}`]);
    for (let i = 1; i < BATCH_SIZE; i++) await t.b.next("w1");
    await t.b.next("w1");
    expect(t.calls.filter((c) => c.startsWith("orphans"))).toHaveLength(1);
    expect(t.timers).toHaveLength(1);
  });
  it("ORPHAN_GRACE_MS is longer than fly.toml's kill_timeout", async () => {
    const { readFileSync } = await import("node:fs");
    const kill = Number(/kill_timeout\s*=\s*"(\d+)s"/.exec(readFileSync("fly.toml", "utf8"))?.[1]);
    expect(kill).toBeGreaterThan(0);
    expect(ORPHAN_GRACE_MS).toBeGreaterThan(kill * 1000);
  });
});
