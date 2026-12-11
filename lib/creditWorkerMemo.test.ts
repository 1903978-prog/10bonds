// Cost programme (05 Dec 2026): the Lenovo worker's asks are answered from memory where nothing can have changed. These tests run the real code against a fake database that records every statement.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let tokenRows = 1;                        // how many rows the token UPDATE returns (1 = valid token)
let pausedValue = "0";
let pauseGate: Promise<void> | null = null;
let failWorkerWrite = false;             // the heartbeat INSERT fails (database down)
const fake = ((strings: TemplateStringsArray) => {
  const text = strings.join("?");
  calls.push(text);
  if (/update app\.credit_research_tokens set last_used_at/.test(text)) return Promise.resolve(Array.from({ length: tokenRows }, () => ({ "?column?": 1 })));
  if (failWorkerWrite && /insert into app\.credit_research_workers/.test(text)) return Promise.reject(new Error("db down"));
  if (/from app\.credit_research_settings where key = 'paused'/.test(text)) { const v = pausedValue; return (pauseGate ?? Promise.resolve()).then(() => [{ value: v }]); }
  return Promise.resolve([]);
}) as unknown as ((...a: unknown[]) => Promise<unknown[]>) & { json: (x: unknown) => unknown };
fake.json = (x: unknown) => x;
vi.mock("./accounts", () => ({ accountsSql: async () => fake }));
vi.mock("./creditAnalysisDb", () => ({ loadCreditAnalysis: async () => null }));
vi.mock("./bonds", () => ({ allBondIsinsForResearch: async () => [] }));

const TOKEN = "Bearer crw_" + "a".repeat(64);
const count = (re: RegExp) => calls.filter((c) => re.test(c)).length;
let db: typeof import("./creditResearchDb");

beforeEach(async () => {
  vi.useRealTimers();
  vi.resetModules();
  calls.length = 0; tokenRows = 1; pausedValue = "0"; pauseGate = null; failWorkerWrite = false;
  db = await import("./creditResearchDb");
  calls.length = 0;                       // forget the one-time table setup statements
});

describe("token", () => {
  it("an unknown token is rejected and never remembered", async () => {
    tokenRows = 0;
    expect(await db.tokenValid(TOKEN)).toBe(false);
    expect(await db.tokenValid(TOKEN)).toBe(false);
    expect(count(/update app\.credit_research_tokens set last_used_at/)).toBe(2);
    expect(await db.tokenValid("Bearer nonsense")).toBe(false);
  });
  it("a valid token is checked once, then answered from memory", async () => {
    expect(await db.tokenValid(TOKEN)).toBe(true);
    expect(await db.tokenValid(TOKEN)).toBe(true);
    expect(await db.tokenValid(TOKEN)).toBe(true);
    expect(count(/update app\.credit_research_tokens set last_used_at/)).toBe(1);
  });
  it("a revoke through the admin path stops a remembered token at once", async () => {
    expect(await db.tokenValid(TOKEN)).toBe(true);
    await db.revokeWorkerTokens();
    tokenRows = 0;                        // the database now answers 'revoked'
    expect(await db.tokenValid(TOKEN)).toBe(false);
  });
  it("a remembered token expires after 6 hours (11 Dec 2026; was 10 minutes, which woke Neon every 10 minutes while the worker was busy)", async () => {
    vi.useFakeTimers();
    expect(await db.tokenValid(TOKEN)).toBe(true);
    vi.advanceTimersByTime(6 * 60 * 60_000 - 60_000);
    tokenRows = 0;
    expect(await db.tokenValid(TOKEN)).toBe(true);              // still remembered a minute before the end
    vi.advanceTimersByTime(60_000 + 1000);
    tokenRows = 0;
    expect(await db.tokenValid(TOKEN)).toBe(false);
  });
});

describe("pause switch", () => {
  it("is read once and remembered; pausing or resuming takes effect on the next ask", async () => {
    expect(await db.isPaused()).toBe(false);
    pausedValue = "1";
    expect(await db.isPaused()).toBe(false);                    // remembered
    expect(count(/key = 'paused'/)).toBe(1);
    await db.setPaused(true);
    expect(await db.isPaused()).toBe(true);
  });
  it("an answer read before an admin switch is never remembered (no lost pause)", async () => {
    let release!: () => void;
    pauseGate = new Promise<void>((r) => { release = r; });
    const slow = db.isPaused();                                  // reads "0" but its answer is delayed
    for (let i = 0; i < 50 && count(/key = 'paused'/) === 0; i++) await new Promise((r) => setTimeout(r, 1));      // wait until the read has really been sent
    expect(count(/key = 'paused'/)).toBe(1);
    pausedValue = "1";
    pauseGate = null;
    await db.setPaused(true);                                    // admin presses Pause meanwhile
    release();
    await slow;
    expect(await db.isPaused()).toBe(true);
  });
  it("is read again after 6 hours (11 Dec 2026; was 30 minutes)", async () => {
    vi.useFakeTimers();
    await db.isPaused();
    vi.advanceTimersByTime(6 * 60 * 60_000 - 60_000);
    await db.isPaused();
    expect(count(/key = 'paused'/)).toBe(1);
    vi.advanceTimersByTime(60_000 + 1000);
    await db.isPaused();
    expect(count(/key = 'paused'/)).toBe(2);
  });
});

describe("idle asks and monitoring", () => {
  const ask = { model: "qwen3:8b", host: "lenovo", stage: "idle", version: "1", diag: "ok" };
  it("30 idle asks one minute apart write the heartbeat once, yet the monitoring still sees the worker", async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 30; i++) { await db.touchWorker("w-1", { ...ask, isin: null }); vi.advanceTimersByTime(60_000); }
    expect(count(/insert into app\.credit_research_workers/)).toBe(1);
    const seen = db.freshestAsk();
    expect(seen?.workerId).toBe("w-1");
    expect(seen!.secondsAgo).toBeLessThan(180);                 // connected, though the row is up to 30 minutes old
  });
  it("after a job the next idle ask writes the idle state again (no stale bond or stage)", async () => {
    await db.touchWorker("w-1", { ...ask, isin: null });
    await db.touchWorker("w-1", { ...ask, stage: "extracting", isin: "XS0000000001" });
    const before = count(/insert into app\.credit_research_workers/);
    await db.touchWorker("w-1", { ...ask, isin: null });
    expect(count(/insert into app\.credit_research_workers/)).toBe(before + 1);
  });
  it("a failed heartbeat write is not remembered: the next ask writes it again", async () => {
    failWorkerWrite = true;
    await expect(db.touchWorker("w-1", { ...ask, isin: null })).rejects.toThrow("db down");
    failWorkerWrite = false;
    await db.touchWorker("w-1", { ...ask, isin: null });          // same ask, one minute later: must be written (the first never reached the database)
    expect(count(/insert into app\.credit_research_workers/)).toBe(2);
    await db.touchWorker("w-1", { ...ask, isin: null });          // now it is remembered
    expect(count(/insert into app\.credit_research_workers/)).toBe(2);
  });
  it("a change of model or stage is written at once", async () => {
    await db.touchWorker("w-1", { ...ask, isin: null });
    await db.touchWorker("w-1", { ...ask, stage: "ollama-down", isin: null });
    expect(count(/insert into app\.credit_research_workers/)).toBe(2);
  });
});

describe("'no job waiting'", () => {
  it("is remembered 10 minutes, and cleared by a new job, a retry, an admin action", async () => {
    db.markWorkerIdle();
    expect(db.workerIdleCached()).toBe(true);
    await db.enqueueIsins(["XS0000000001"], false).catch(() => undefined);
    expect(db.workerIdleCached()).toBe(false);
    db.markWorkerIdle(); await db.retryFailed().catch(() => undefined);
    expect(db.workerIdleCached()).toBe(false);
    db.markWorkerIdle(); db.forgetWorkerMemo();
    expect(db.workerIdleCached()).toBe(false);
    vi.useFakeTimers();
    db.markWorkerIdle();
    vi.advanceTimersByTime(10 * 60_000 + 1000);
    expect(db.workerIdleCached()).toBe(false);
  });
  it("an answer found before a new job or admin action arrived is never remembered", async () => {
    const seen = db.idleGeneration();
    db.wakeIdleWorker();                                         // a job was added while the ask was looking
    db.markWorkerIdle(seen);
    expect(db.workerIdleCached()).toBe(false);
    const seen2 = db.idleGeneration();
    db.forgetWorkerMemo();                                       // an admin action ran meanwhile
    db.markWorkerIdle(seen2);
    expect(db.workerIdleCached()).toBe(false);
    db.markWorkerIdle(db.idleGeneration());
    expect(db.workerIdleCached()).toBe(true);
  });
});
