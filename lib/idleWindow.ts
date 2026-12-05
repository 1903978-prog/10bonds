/**
 * One database window every 6 hours (Livio, 05 Dec 2026, Neon cost programme; 2 hours from 04 Dec, 30 minutes before, which woke Neon 48 times a day). Comments elsewhere that say "2 hours" or "2.5 hours" mean this window and cache now (6 and 6.5 hours). Neon sleeps after 5 idle minutes, but the public site asked the database every
 * few seconds (visit counts, settings, caches of 1 to 2 minutes), so the compute never slept. Now public requests are answered from memory: every cache lives
 * 6.5 hours, and one timer re-reads all of them together, and writes the buffered visit counts and events, in a single burst. Between bursts a visitor's request
 * does not touch the database. An admin save still updates the cache of this server at once (the machine is a single one). Stripe, sign-in and the
 * switches that decide whether an e-mail is sent do not use this; they read the database themselves.
 */
export const WINDOW_MS = 360 * 60_000;      // 05 Dec 2026 (cost programme): 6 hours (was 2): about 4 wake-ups a day instead of 12
/** How long a public cache entry is trusted; longer than the window, so the window always renews it first. */
export const CACHE_MS = 390 * 60_000;

type Job = () => Promise<unknown>;
const refreshers: Job[] = [];
const writers: Job[] = [];
let timer: ReturnType<typeof setInterval> | null = null;
let running: Promise<void> | null = null;

/** Registers something to re-read in each window (a cache). Safe to call more than once per module load. */
export function onWindowRefresh(job: Job) { refreshers.push(job); arm(); }
/** Registers something to write in each window (buffered counts and events) and when the server stops. */
export function onWindowFlush(job: Job) { writers.push(job); arm(); }

function arm() {
  if (timer || typeof setInterval !== "function") return;
  timer = setInterval(() => { void runWindow(); }, WINDOW_MS);
  timer.unref?.();
  // A release stops the machine with SIGTERM; graceful-exit.cjs keeps answering for 12 s and then exits, so write now and once more just before that exit.
  if (typeof process !== "undefined" && process.on) {
    const last = () => { void flushNow(); setTimeout(() => { void flushNow(); }, 10_500).unref?.(); };
    process.on("SIGTERM", last);
    process.on("SIGINT", last);
  }
}

const JOB_MS = 2 * 60_000;
/** One slow or hung job never blocks the others or the next window. */
const limited = <T,>(job: () => Promise<T>): Promise<T> =>
  Promise.race([job(), new Promise<T>((_, reject) => { const t = setTimeout(() => reject(new Error("took longer than 2 minutes")), JOB_MS); t.unref?.(); })]);

/** Writes everything buffered now (also used when a buffer grows too large and when the server stops). */
export function flushNow(): Promise<void> {
  return (async () => { for (const w of writers) await limited(w).catch((e) => console.error("[window] write failed:", (e as Error).message)); })();
}

/** The burst: writes first, then renews every cache. A failing job never stops the others. */
export function runWindow(): Promise<void> {
  running ??= (async () => {
    await flushNow();
    for (const r of refreshers) await limited(r).catch((e) => console.error("[window] refresh failed:", (e as Error).message));
  })().finally(() => { running = null; });
  return running;
}

/**
 * A bounded in-memory queue: items wait for the next window. Each item leaves the queue only when its own write succeeded, so a failure half way
 * never writes an item twice; a full queue is written at once so nothing grows without limit.
 */
export function makeBuffer<T>(writeOne: (item: T) => Promise<void>, max = 2000) {
  const items: T[] = [];
  let flushing: Promise<void> | null = null;
  const flush = (): Promise<void> => {
    flushing ??= (async () => { while (items.length) { await writeOne(items[0]); items.shift(); } })().finally(() => { flushing = null; });
    return flushing;
  };
  onWindowFlush(flush);
  return {
    push(item: T) { items.push(item); if (items.length >= max) void flush().catch(() => {}); },
    flush,
    size: () => items.length,
    /** Removes the waiting items that match (after a write already running has finished), e.g. everything of one visitor. */
    async drop(match: (item: T) => boolean) {
      await (flushing ?? Promise.resolve()).catch(() => {});
      for (let i = items.length - 1; i >= 0; i--) if (match(items[i])) items.splice(i, 1);
    },
  };
}
