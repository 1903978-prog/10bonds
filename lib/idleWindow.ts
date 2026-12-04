/**
 * One database window every 30 minutes (Livio, 04 Dec 2026, Neon cost target). Neon sleeps after 5 idle minutes, but the public site asked the database every
 * few seconds (visit counts, settings, caches of 1 to 2 minutes), so the compute never slept. Now public requests are answered from memory: every cache lives
 * 45 minutes, and one timer re-reads all of them together, and writes the buffered visit counts and events, in a single burst. Between bursts a visitor's request
 * does not touch the database. An admin save still updates the cache of this server at once (the machine is a single one). Stripe, sign-in and the
 * switches that decide whether an e-mail is sent do not use this; they read the database themselves.
 */
export const WINDOW_MS = 30 * 60_000;
/** How long a public cache entry is trusted; longer than the window, so the window always renews it first. */
export const CACHE_MS = 45 * 60_000;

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
  if (typeof process !== "undefined" && process.on) process.on("SIGTERM", () => { void flushNow(); });
}

/** Writes everything buffered now (also used when a buffer grows too large and when the server stops). */
export function flushNow(): Promise<void> {
  return (async () => { for (const w of writers) await w().catch((e) => console.error("[window] write failed:", (e as Error).message)); })();
}

/** The burst: writes first, then renews every cache. A failing job never stops the others. */
export function runWindow(): Promise<void> {
  running ??= (async () => {
    await flushNow();
    for (const r of refreshers) await r().catch((e) => console.error("[window] refresh failed:", (e as Error).message));
  })().finally(() => { running = null; });
  return running;
}

/** A bounded in-memory queue: items wait for the next window, and a full queue is written at once so nothing is lost or grows without limit. */
export function makeBuffer<T>(write: (items: T[]) => Promise<void>, max = 2000) {
  let items: T[] = [];
  let flushing: Promise<void> | null = null;
  const flush = async () => {
    if (flushing) return flushing;
    if (items.length === 0) return;
    const batch = items; items = [];
    flushing = write(batch).catch((e) => { items = batch.concat(items).slice(-max * 2); throw e; }).finally(() => { flushing = null; });
    return flushing;
  };
  onWindowFlush(flush);
  return { push(item: T) { items.push(item); if (items.length >= max) void flush().catch(() => {}); }, flush, size: () => items.length };
}
