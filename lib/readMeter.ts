/**
 * Database read meter (13 Dec 2026, Livio: name what makes 10bonds read ~0.34 GB a day from Neon). Every AWAITED query on the two database
 * clients (lib/bonds.ts, lib/accounts.ts) adds its result size to an hourly ledger kept in memory (48 hours, no table, no database write).
 * A query is labelled by its fixed SQL text only (the template's static parts: values are parameters, never part of the label).
 * Size = an estimate of what came over the wire: the characters of every returned value (Buffers by their byte length).
 * Shown, as numbers and labels only, on /api/health/version (`dbReads`). Off with READ_METER_OFF=1.
 */
import { readMeterOff } from "./config";
import { log } from "./logger";

type Entry = { calls: number; rows: number; bytes: number };
type Ledger = Map<string, Map<string, Entry>>;
const KEEP_HOURS = 48;
const g = globalThis as unknown as { __tbReadMeter?: Ledger };
const ledger: Ledger = (g.__tbReadMeter ??= new Map());

/** The fixed text of a tagged-template query, whitespace folded, at most 120 characters. Pure. */
export function labelOf(strings: readonly string[]): string {
  return strings.join("$").replace(/\s+/g, " ").trim().slice(0, 120);
}
/** Estimated size of a result set (array of row objects or arrays). Pure. */
export function sizeOf(rows: unknown): { rows: number; bytes: number } {
  if (!Array.isArray(rows)) return { rows: 0, bytes: 0 };
  let bytes = 0;
  for (const r of rows) {
    const vals = Array.isArray(r) ? r : r && typeof r === "object" ? Object.values(r as Record<string, unknown>) : [r];
    for (const v of vals) {
      if (v == null) continue;
      if (typeof v === "string") bytes += v.length;
      else if (v instanceof Uint8Array) bytes += v.byteLength;
      else if (v instanceof Date) bytes += 24;
      else if (typeof v === "object") bytes += JSON.stringify(v)?.length ?? 0;
      else bytes += String(v).length;
    }
  }
  return { rows: rows.length, bytes };
}
export function noteRead(source: string, label: string, result: unknown, now = Date.now()): void {
  const hour = new Date(Math.floor(now / 3_600_000) * 3_600_000).toISOString().slice(0, 13) + ":00Z";
  let m = ledger.get(hour); if (!m) { m = new Map(); ledger.set(hour, m); }
  const key = `${source} | ${label}`; const e = m.get(key) ?? { calls: 0, rows: 0, bytes: 0 };
  const s = sizeOf(result); e.calls++; e.rows += s.rows; e.bytes += s.bytes; m.set(key, e);
  while (ledger.size > KEEP_HOURS) ledger.delete(ledger.keys().next().value!);
}
/** Newest hour first: total MB and the top queries by size. */
export function readSummary(top = 10): Array<{ hour: string; mb: number; calls: number; top: Array<{ query: string; calls: number; rows: number; mb: number }> }> {
  const mb = (b: number) => Math.round(b / 1e4) / 100;
  return [...ledger].reverse().map(([hour, m]) => {
    let bytes = 0, calls = 0; for (const v of m.values()) { bytes += v.bytes; calls += v.calls; }
    return { hour, mb: mb(bytes), calls, top: [...m].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, top).map(([query, v]) => ({ query, calls: v.calls, rows: v.rows, mb: mb(v.bytes) })) };
  });
}
export function resetReadMeterForTests(): void { ledger.clear(); }

/**
 * Slow-query warning (01 Jan 2027). SLOW_QUERY_MS is the threshold in milliseconds; unset, empty, 0 or not a number means OFF (no noise by default).
 * A query that took at least that long logs one warn line with its fixed label (never values) and the duration. Pure: testable without a database.
 */
export function slowThresholdMs(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.SLOW_QUERY_MS);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
export function noteSlow(source: string, label: string, ms: number, env: Record<string, string | undefined> = process.env): boolean {
  const limit = slowThresholdMs(env);
  if (!limit || ms < limit) return false;
  log.warn("slow_query", { source, label, ms: Math.round(ms), limitMs: limit });
  return true;
}

const isTemplate = (a: unknown): a is TemplateStringsArray => Array.isArray(a) && Object.prototype.hasOwnProperty.call(a, "raw");
/**
 * The client with metering: a tagged-template call returns the same query, wrapped so that ONLY when it is awaited (then) its result is
 * counted. A query used as a fragment inside another query is never awaited, so it is never run twice or counted. Every other call
 * (helpers like sql(list), sql.unsafe, sql.begin, properties) passes straight through.
 */
export function metered<T extends object>(sql: T, source: string): T {
  if (readMeterOff()) return sql;
  return new Proxy(sql, {
    apply(target, thisArg, args) {
      const q = Reflect.apply(target as (...a: unknown[]) => unknown, thisArg, args);
      if (!isTemplate(args[0]) || !q || typeof (q as { then?: unknown }).then !== "function") return q;
      const label = labelOf(args[0]);
      return new Proxy(q as object, {
        get(t, p) {
          if (p === "then") return (ok?: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => {
            const started = Date.now();
            return (t as Promise<unknown>).then((res) => { try { noteRead(source, label, res); noteSlow(source, label, Date.now() - started); } catch { /* never break a query */ } return ok ? ok(res) : res; }, bad);
          };
          const v = Reflect.get(t, p, t);
          return typeof v === "function" ? v.bind(t) : v;
        },
      });
    },
  }) as T;
}
