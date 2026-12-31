/**
 * Credit worker in batches (Livio, 11 Dec 2026, Neon cost fix 1).
 *
 * Why: on 10 Dec the Lenovo research worker ran all day. Every job claimed, sent a heartbeat every 2 minutes, read and wrote the shared memory and
 * posted its result, and every one of those calls wrote to Neon at once. Neon only sleeps after 5 idle minutes, so it stayed awake 16 hours
 * (15,916 compute-unit seconds, about 4x a normal day).
 *
 * Now the site claims up to BATCH_SIZE jobs in ONE statement (leased for BATCH_LEASE_MINUTES) and hands them out one by one from memory.
 * Heartbeats, results, failures and shared-memory writes are kept in memory and written together in one burst: when the batch is used up
 * (the next claim needs the database anyway), in the 6-hour window (lib/idleWindow.ts), when a result has waited MAX_PENDING_MS, and when the
 * server stops (SIGTERM; jobs not yet handed out are given back to the queue without counting an attempt). Neon then wakes a few times a day.
 *
 * Nothing about the research changes: the same jobs in the same order, the same server-side validation, scoring and atomic publication
 * (completeJob), only later. The worker program on the Lenovo needs no update: the routes keep their answers.
 *
 * Limits (memory is per server process): a crash (not a normal stop) loses results not yet written; their jobs are handed out again after the
 * lease runs out. A job that is not in this server's memory (e.g. claimed before a release) falls back to the old direct database path.
 * While a batch is held, Admin shows its jobs as "processing", and finished results appear there after the burst (up to MAX_PENDING_MS later).
 */
import * as db from "./creditResearchDb";
import type { Claimed, CompleteResult } from "./creditResearchDb";
import type { ResearchFacts } from "./creditScoring";
import type { PublicBond } from "./types";
import { onWindowFlush } from "./idleWindow";

export const BATCH_SIZE = 30;                          // about 2 hours of work at ~15 jobs an hour
export const BATCH_LEASE_MINUTES = 6 * 60;            // a batch held by a server that died is handed out again after 6 hours
export const HAND_OUT_MARGIN_MS = 30 * 60_000;        // a job is only handed out while its database lease has at least 30 minutes left
export const MAX_PENDING_MS = 3 * 60 * 60_000;        // a finished result is written at the latest 3 hours after it arrived
export const MAX_PENDING_ITEMS = 2 * BATCH_SIZE;
export const ORPHAN_GRACE_MS = 35_000;                // fly.toml kill_timeout is 30 s: during a blue-green release the old process may still hold its batch for that long
export const MAX_WRITE_TRIES = 5;                     // a held result whose write keeps failing is dropped after 5 bursts (its job is researched again after the lease)

export type Usage = { model: string; ms: number; tokensIn: number; tokensOut: number };
export type Extra = { known: unknown; hints: unknown; bond: PublicBond | null };
export type Handout = Claimed & Omit<Extra, "bond">;
type Waiting = Claimed & Extra;
type Pending =
  | { kind: "complete"; at: number; tries?: number; workerId: string; isin: string; facts: ResearchFacts; usage: Usage; bond: PublicBond | null }
  | { kind: "fail"; at: number; tries?: number; workerId: string; isin: string; error: string; usage: { model?: string; ms?: number } };

export type Deps = {
  claimJobs: (workerId: string, n: number, leaseMinutes: number) => Promise<Claimed[]>;
  releaseJobs: (workerId: string, isins: string[]) => Promise<number>;
  /** Optional (31 Dec 2026): gives back what this worker holds in the database from before this process started (a hard stop lost the memory). */
  releaseOrphans?: (workerId: string, startedAtMs: number) => Promise<number>;
  /** When this process started (ms); jobs claimed before it cannot be held in this process's memory. Default: when the batcher was created. */
  startedAt?: number;
  /** Runs `fn` after `ms` (default: an unreferenced timer). Only for the orphan sweep's grace window; tests replace it. */
  later?: (ms: number, fn: () => void) => void;
  heartbeat: (workerId: string, isin: string, stage: string) => Promise<boolean>;
  completeJob: (workerId: string, facts: ResearchFacts, usage: Usage) => Promise<CompleteResult>;
  failJob: (workerId: string, isin: string, error: string, usage: { model?: string; ms?: number }) => Promise<boolean>;
  kbAll: () => Promise<Record<string, unknown>>;
  kbPut: (entries: Record<string, unknown>) => Promise<{ saved: number; rejected: string[] }>;
  writeWorkers: () => Promise<void>;
  extras: (isins: string[]) => Promise<Map<string, Extra>>;
  enrich: (facts: ResearchFacts, bond: PublicBond | null) => Promise<ResearchFacts>;
  now: () => number;
};

/** What the claim route used to look up per job (the site's copy of the bond, the owner's reference case), now once per batch. */
async function defaultExtras(isins: string[]): Promise<Map<string, Extra>> {
  const { loadBondsByIsin } = await import("./bonds");
  const bonds = new Map((await loadBondsByIsin(isins).catch(() => [])).map((r) => [r.bond.isin.trim().toUpperCase(), r.bond]));
  const refs: { isin: string; issuer: string; lei: string | null; data: unknown }[] = await db.referenceCases().then((r) => [...r] as unknown as { isin: string; issuer: string; lei: string | null; data: unknown }[]).catch(() => []);
  const out = new Map<string, Extra>();
  for (const isin of isins) {
    const found = bonds.get(isin.trim().toUpperCase()) ?? null;
    const known = found ? { name: found.name, issuer: found.issuer, country: found.country, currency: found.currency, coupon: found.coupon, maturity: found.maturity, seniority: found.seniority ?? null, couponType: found.couponType ?? null, ratingSp: found.ratingSp, ratingMoodys: found.ratingMoodys, ratingFitch: found.ratingFitch } : null;
    // Reference cases (owner's worked examples) seed the retrieval: their LEI and the official source pages to read first.
    const ref = refs.find((r) => r.isin === isin);
    const data = ref?.data as { sources?: { url: string; label: string; priority: number }[] } | undefined;
    const hints = ref ? { lei: ref.lei ?? null, issuer: ref.issuer, sources: (data?.sources ?? []).map((x) => ({ url: x.url, label: x.label, priority: x.priority })) } : null;
    out.set(isin, { known, hints, bond: found });
  }
  return out;
}

async function defaultEnrich(facts: ResearchFacts, bond: PublicBond | null): Promise<ResearchFacts> {
  const { enrichFromFeed } = await import("./creditFeedFacts");
  return enrichFromFeed(facts, bond);
}

export function createBatcher(deps: Deps) {
  const waiting = new Map<string, { jobs: Waiting[]; leaseUntil: number }>();
  const active = new Map<string, { workerId: string; leaseUntil: number; bond: PublicBond | null }>();
  const pending: Pending[] = [];
  const swept = new Set<string>();                        // workers whose leftovers from before this process started were already given back
  const startedAt = deps.startedAt ?? deps.now();
  let kb: Map<string, unknown> | null = null;
  const dirty = new Set<string>();
  let closing = false;
  let burst: Promise<void> = Promise.resolve();

  /** One burst at a time, in order. */
  const serial = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = burst.then(job, job);
    burst = run.then(() => undefined, () => undefined);
    return run;
  };

  async function writePending(): Promise<void> {
    while (pending.length) {
      const p = pending[0];
      try {
        if (p.kind === "complete") {
          const r = await deps.completeJob(p.workerId, await deps.enrich(p.facts, p.bond), p.usage);
          if (!r.ok) console.error(`[credit-batch] result for ${p.isin} not published: ${r.error}`);
        } else {
          const ok = await deps.failJob(p.workerId, p.isin, p.error, p.usage);
          if (!ok) console.error(`[credit-batch] failure for ${p.isin} not recorded (job no longer held by ${p.workerId})`);
        }
      } catch (e) {
        // A database error keeps the item for the next burst. One that keeps failing (a bad payload) is dropped after MAX_WRITE_TRIES, so it never blocks the
        // items behind it or the next claim for good; its job stays leased and is researched again when the lease runs out.
        p.tries = (p.tries ?? 0) + 1;
        if (p.tries < MAX_WRITE_TRIES) throw e;
        console.error(`[credit-batch] ${p.kind} for ${p.isin} dropped after ${p.tries} failed writes: ${(e as Error).message}`);
      }
      pending.shift();
    }
    if (dirty.size && kb) {
      const keys = [...dirty];
      for (let i = 0; i < keys.length; i += 60) {
        const chunk = keys.slice(i, i + 60).filter((k) => kb!.get(k) !== undefined);
        if (chunk.length) await deps.kbPut(Object.fromEntries(chunk.map((k) => [k, kb!.get(k)])));   // the same object the worker sent
        for (const k of keys.slice(i, i + 60)) dirty.delete(k);
      }
    }
    await deps.writeWorkers();
  }

  /** Writes everything held in memory (results, failures, shared memory, worker rows). Used by the bursts, the 6-hour window and the stop. */
  function flush(): Promise<void> {
    return serial(writePending);
  }

  // One read even when two requests ask at once (a second read would replace the map and drop a write held in it).
  let kbLoading: Promise<Map<string, unknown>> | null = null;
  function ensureKb(): Promise<Map<string, unknown>> {
    if (kb) return Promise.resolve(kb);
    kbLoading ??= deps.kbAll().then((rows) => (kb = new Map(Object.entries(rows)))).finally(() => { kbLoading = null; });
    return kbLoading;
  }

  function staleBatch(workerId: string): string[] {
    const b = waiting.get(workerId);
    if (!b || b.leaseUntil - deps.now() >= HAND_OUT_MARGIN_MS) return [];
    waiting.delete(workerId);
    return b.jobs.map((j) => j.isin);
  }

  const handOut = (workerId: string, b: { jobs: Waiting[]; leaseUntil: number }): Handout | null => {
    const j = b.jobs.shift();
    if (!b.jobs.length) waiting.delete(workerId);
    if (!j) return null;
    active.set(j.isin, { workerId, leaseUntil: b.leaseUntil, bond: j.bond });
    const { bond: _, ...out } = j;
    return out;
  };

  function releaseWaiting(workerId?: string): Promise<number> {
    return serial(async () => {
      let n = 0;
      for (const [w, b] of [...waiting]) {
        if (workerId && w !== workerId) continue;
        waiting.delete(w);
        n += await deps.releaseJobs(w, b.jobs.map((j) => j.isin));
      }
      return n;
    });
  }

  const oldPending = () => pending.length >= MAX_PENDING_ITEMS || (pending.length > 0 && deps.now() - pending[0].at >= MAX_PENDING_MS);

  return {
    /** The worker's next job. From memory while the batch lasts (no database work); otherwise one burst: write what is held, claim the next batch. */
    async next(workerId: string): Promise<Handout | null> {
      if (closing) return null;
      const stale = staleBatch(workerId);
      const b = waiting.get(workerId);
      if (b?.jobs.length) {
        if (oldPending()) void flush().catch((e) => console.error("[credit-batch] write failed:", (e as Error).message));
        return handOut(workerId, b);
      }
      return serial(async () => {
        if (closing) return null;
        const again = waiting.get(workerId);              // another ask of the same worker may have claimed meanwhile
        if (again?.jobs.length) return handOut(workerId, again);
        // A write that fails here never stops the claim: research goes on and the held items are tried again in the next burst.
        await writePending().catch((e) => console.error("[credit-batch] write failed:", (e as Error).message));
        if (stale.length) await deps.releaseJobs(workerId, stale);
        // The first claim of a worker in this process: nothing is in memory yet, so anything the database still shows as held by this worker from before the start is
        // an orphan of a hard stop. Never within ORPHAN_GRACE_MS of the start: an old process of a blue-green release may still be holding its batch (and flushing results).
        // Then the sweep is run once the grace is over (the SQL only touches jobs not updated since the start, so the batch claimed below is safe). A failed sweep never
        // stops the claim (the 6-hour lease is the last resort).
        if (!swept.has(workerId) && deps.releaseOrphans) {
          swept.add(workerId);
          const sweep = () => deps.releaseOrphans!(workerId, startedAt).then((n) => { if (n) console.log(`[credit-batch] gave back ${n} job(s) held from before this server started`); }, (e) => { swept.delete(workerId); console.error("[credit-batch] orphan release failed:", (e as Error).message); });
          const wait = startedAt + ORPHAN_GRACE_MS - deps.now();
          if (wait > 0) (deps.later ?? ((ms, fn) => { const t = setTimeout(fn, ms); (t as { unref?: () => void }).unref?.(); }))(wait, () => { void serial(sweep); });
          else await sweep();
        }
        const claimed = await deps.claimJobs(workerId, BATCH_SIZE, BATCH_LEASE_MINUTES);
        if (!claimed.length) return null;
        const leaseUntil = deps.now() + BATCH_LEASE_MINUTES * 60_000;
        const extra = await deps.extras(claimed.map((j) => j.isin));
        await ensureKb().catch(() => null);               // the shared memory for the whole batch, read in the same burst
        const nb = { jobs: claimed.map((j) => ({ ...j, ...(extra.get(j.isin) ?? { known: null, hints: null, bond: null }) })), leaseUntil };
        waiting.set(workerId, nb);
        return handOut(workerId, nb);
      });
    },

    /** Keeps a job alive. A job held in memory needs no database write; any other job (e.g. claimed before a release) uses the database as before and is then held here. */
    async beat(workerId: string, isin: string, stage: string): Promise<boolean> {
      const a = active.get(isin);
      if (a && a.workerId === workerId && deps.now() < a.leaseUntil) return true;
      const ok = await deps.heartbeat(workerId, isin, stage);
      if (ok) active.set(isin, { workerId, leaseUntil: deps.now() + db.LEASE_MINUTES * 60_000 - 60_000, bond: a?.bond ?? null });
      else if (a?.workerId === workerId) active.delete(isin);
      return ok;
    },

    /** A finished result for a job held here: kept for the next burst (null = not held here, the caller publishes it directly as before). */
    complete(workerId: string, isin: string, facts: ResearchFacts, usage: Usage): { ok: true; queued: true } | null {
      const a = active.get(isin);
      if (closing || !a || a.workerId !== workerId) return null;    // while stopping, results go straight to the database (the old path)
      active.delete(isin);
      pending.push({ kind: "complete", at: deps.now(), workerId, isin, facts, usage, bond: a.bond });
      if (oldPending()) void flush().catch((e) => console.error("[credit-batch] write failed:", (e as Error).message));
      return { ok: true, queued: true };
    },

    /** A job given back with a reason, for a job held here (false = not held here). */
    fail(workerId: string, isin: string, error: string, usage: { model?: string; ms?: number }): boolean {
      const a = active.get(isin);
      if (closing || !a || a.workerId !== workerId) return false;
      active.delete(isin);
      pending.push({ kind: "fail", at: deps.now(), workerId, isin, error, usage });
      if (oldPending()) void flush().catch((e) => console.error("[credit-batch] write failed:", (e as Error).message));
      return true;
    },

    /** Shared memory of the workers, answered from memory (read from the database once, in a burst, or here when not read yet). */
    async kbGet(keys: string[]): Promise<Record<string, unknown>> {
      const m = await ensureKb();
      const ok = keys.filter((k) => db.KB_KEY.test(k)).slice(0, 60);
      return Object.fromEntries(ok.filter((k) => m.has(k)).map((k) => [k, m.get(k)]));
    },
    async kbPut(entries: Record<string, unknown>): Promise<{ saved: number; rejected: string[] }> {
      const m = await ensureKb();
      let saved = 0; const rejected: string[] = [];
      for (const [k, v] of Object.entries(entries).slice(0, 60)) {
        if (!db.kbEntryValid(k, v)) { rejected.push(k.slice(0, 60)); continue; }
        m.set(k, v); dirty.add(k); saved++;                // held as the object, as the database now stores and returns it (#589)
      }
      return { saved, rejected };
    },

    /** Jobs claimed but not handed out go back to the queue (pause, or the server stops). */
    releaseWaiting,

    /** Normal stop (SIGTERM): no new hand-outs, everything held is written, unstarted jobs go back to the queue. */
    async shutdown(): Promise<void> {
      closing = true;
      // Unstarted jobs go back first and without waiting for a burst already queued (the 12-second stop may not leave time for both).
      const now = [...waiting].map(([w, x]) => { waiting.delete(w); return deps.releaseJobs(w, x.jobs.map((j) => j.isin)); });
      await Promise.all(now);
      await flush();
      await releaseWaiting();                            // a batch claimed by a burst that was already running
    },

    flush,
    /** For the tests and the admin view. */
    state: () => ({ waiting: [...waiting.values()].reduce((n, b) => n + b.jobs.length, 0), active: active.size, pending: pending.length, dirtyKb: dirty.size, closing }),
  };
}

export type Batcher = ReturnType<typeof createBatcher>;

let shared: Batcher | null = null;
/** The one batcher of this server process (created on first use, so tests and builds never start timers). */
export function creditBatch(): Batcher {
  if (shared) return shared;
  const b = createBatcher({
    claimJobs: db.claimJobs, releaseJobs: db.releaseJobs, releaseOrphans: db.releaseOrphans, startedAt: Date.now() - Math.round(process.uptime() * 1000), heartbeat: db.heartbeat, completeJob: db.completeJob, failJob: db.failJob,
    kbAll: db.kbAll, kbPut: db.kbPut, writeWorkers: db.writeRememberedWorkers, extras: defaultExtras, enrich: defaultEnrich,
    now: () => Date.now(),
  });
  shared = b;
  onWindowFlush(b.flush);                                 // every 6 hours, and twice when the server stops (lib/idleWindow.ts)
  if (typeof process !== "undefined" && process.on) {
    const stop = () => { void b.shutdown().catch((e) => console.error("[credit-batch] stop failed:", (e as Error).message)); };
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
  }
  return b;
}
