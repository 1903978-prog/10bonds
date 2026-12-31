// Is the bond copy still fresh and shaped as the site expects? lm-op-model copies public_bonds to the site once a week,
// every Monday (Bangkok morning; owner decision 19 Dec 2026, confirmed 31 Dec 2026: the copy stays WEEKLY). If a Monday copy is missed, the site would keep
// showing old yields quietly. These checks make it loud instead.
import { formatDate } from "./formatDate";
import { STALE_DAYS } from "./staleRule";

/** The newest yield in the copy older than this many days (against now) = a Monday copy was missed. The same number as every other stale rule: lib/staleRule.ts (7-day cycle + 1 day margin). */
export const STALE_ALERT_DAYS = STALE_DAYS;

/** Columns the site reads from public_bonds. If one disappears, values would turn into blanks without an error. */
export const REQUIRED_COLUMNS = [
  "isin", "name", "issuer", "country", "currency", "coupon", "maturity",
  "rating_sp", "rating_moodys", "rating_fitch", "rating_resolved",
  "gross_ytm", "modified_duration", "ytm_as_of",
] as const;

export function missingColumns(present: Iterable<string>): string[] {
  const have = new Set(present);
  return REQUIRED_COLUMNS.filter((c) => !have.has(c));
}

/** Whole days between the newest yield date and now (0 when the date is in the future or today). */
export function ageDays(asOf: string | null, now = Date.now()): number | null {
  if (!asOf) return null;
  const t = Date.parse(asOf);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86_400_000));
}

export function isStale(asOf: string | null, now = Date.now()): boolean {
  const d = ageDays(asOf, now);
  return d !== null && d > STALE_ALERT_DAYS;
}

export type DataHealth = {
  ok: boolean;
  source: "live" | "sample" | null;
  newest: string | null;
  ageDays: number | null;
  stale: boolean;
  missingColumns: string[];
  duplicateIsins: number;
  rows: number;
  problems: string[];
};

/**
 * Plain-words alarm for an old copy. This site only READS public.public_bonds; the writer is the bond export in lm-op-model (a different project),
 * so nothing can be fixed from here. The text names who must act and where the steps are (docs/data-freshness-31-dec-2026.md).
 */
export function staleMessage(days: number | null, newest: string | null): string {
  const when = newest ? formatDate(newest, "UTC") : "unknown";
  return `Newest yield is ${days} days old (${when}; limit ${STALE_ALERT_DAYS}): a Monday copy from lm-op-model was missed (the copy is weekly). `
    + "Next step: lm-op-model must run its bond export again (this site only reads the copy and cannot refill it); steps in docs/data-freshness-31-dec-2026.md.";
}

/** Puts the raw facts together into one verdict, with each problem written out in plain words. */
export function judge(f: { source: "live" | "sample" | null; newest: string | null; columns: string[]; rows: number; duplicateIsins: number }, now = Date.now()): DataHealth {
  const missing = f.source === "live" ? missingColumns(f.columns) : [];
  const days = ageDays(f.newest, now);
  const stale = f.source === "live" && isStale(f.newest, now);
  const problems: string[] = [];
  if (f.source === null) problems.push("Bond data is not connected.");
  if (missing.length) problems.push(`The bond table lost columns the site reads: ${missing.join(", ")}.`);
  if (stale) problems.push(staleMessage(days, f.newest));
  if (f.source === "live" && f.rows === 0) problems.push("The bond table is empty.");
  if (f.duplicateIsins > 0) problems.push(`${f.duplicateIsins} ISIN(s) appear more than once in the bond table.`);
  return { ok: problems.length === 0, source: f.source, newest: f.newest, ageDays: days, stale, missingColumns: missing, duplicateIsins: f.duplicateIsins, rows: f.rows, problems };
}
