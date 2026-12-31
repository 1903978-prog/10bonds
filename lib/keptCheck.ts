/**
 * Keeps the answer of an expensive check while its key is unchanged AND it is younger than `ttlMs`; a call that arrives while it runs shares that run.
 * Why both: the key (the bond table's signature) does not change when only a rating or credit-analysis update leaves the yields, the count and the
 * data date as they were, so the key alone could keep an old answer until a restart. The time limit bounds that (31 Dec 2026, review of PR 630).
 */
export function keptCheck<T>(ttlMs: number, now: () => number = Date.now) {
  let kept: { key: string; at: number; value: T } | null = null;
  let running: { key: string; run: Promise<T> } | null = null;
  return async function get(key: string, compute: () => Promise<T>): Promise<T> {
    if (kept && kept.key === key && now() - kept.at < ttlMs) return kept.value;
    if (!running || running.key !== key) {
      const run = compute().then((value) => { kept = { key, at: now(), value }; return value; }).finally(() => { if (running?.run === run) running = null; });
      running = { key, run };
    }
    return running.run;
  };
}
