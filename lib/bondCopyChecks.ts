// Read-only quality rules for one row of public.public_bonds (written by lm-op-model; this site never writes it).
// Used by scripts/bond-copy-check.ts and its tests. Nothing here changes data, and nothing here invents a value:
// a missing date stays missing, a bad row is reported, never repaired.
import { isIsinValid } from "./isinCheck";

export type CopyRow = {
  isin: string | null; currency: string | null; gross_ytm: number | null; modified_duration: number | null;
  clean_price: number | null; price_as_of: string | null; ytm_as_of: string | null; price_source: string | null; maturity: string | null;
};

export type CopyIssue =
  | "isin_format" | "isin_check_digit" | "currency_format" | "yield_missing" | "yield_not_positive" | "yield_implausible"
  | "duration_missing" | "duration_not_positive" | "price_not_positive" | "price_implausible" | "price_without_source"
  | "price_without_date" | "price_date_in_future" | "yield_date_missing" | "yield_date_in_future" | "matured";

export const ISSUE_TEXT: Record<CopyIssue, string> = {
  isin_format: "ISIN is not 2 letters + 9 letters/digits + 1 digit",
  isin_check_digit: "ISIN check digit is wrong",
  currency_format: "currency is not a 3-letter code",
  yield_missing: "no yield",
  yield_not_positive: "yield is 0 or negative",
  yield_implausible: "yield above 25 %",
  duration_missing: "no modified duration",
  duration_not_positive: "modified duration is 0 or negative",
  price_not_positive: "price is 0 or negative",
  price_implausible: "price outside 20-200",
  price_without_source: "price has no source",
  price_without_date: "price has no date of its own (price_as_of)",
  price_date_in_future: "price date is in the future",
  yield_date_missing: "no yield date",
  yield_date_in_future: "yield date is in the future",
  matured: "bond has matured",
};

/** The only date a price may be called "as of": its own price_as_of. A yield date is NOT a price date and is never copied into it. */
export function priceDateOf(r: Pick<CopyRow, "clean_price" | "price_as_of">): string | null {
  return r.clean_price != null && r.price_as_of ? r.price_as_of : null;
}

const t = (v: string | null) => (v ? Date.parse(v) : NaN);

/** Every problem one row has (empty list = fine). Counts of "price_without_date" are expected to be high until lm-op-model sends price_as_of. */
export function checkRow(r: CopyRow, now = Date.now()): CopyIssue[] {
  const out: CopyIssue[] = [];
  const isin = r.isin ?? "";
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) out.push("isin_format");
  else if (!isIsinValid(isin)) out.push("isin_check_digit");
  if (!r.currency || !/^[A-Z]{3}$/.test(r.currency)) out.push("currency_format");
  if (r.gross_ytm == null) out.push("yield_missing");
  else if (r.gross_ytm <= 0) out.push("yield_not_positive");
  else if (r.gross_ytm > 25) out.push("yield_implausible");
  if (r.modified_duration == null) out.push("duration_missing");
  else if (r.modified_duration <= 0) out.push("duration_not_positive");
  if (r.clean_price != null) {
    if (r.clean_price <= 0) out.push("price_not_positive");
    else if (r.clean_price < 20 || r.clean_price > 200) out.push("price_implausible");
    if (!r.price_source || !r.price_source.trim()) out.push("price_without_source");
    if (!r.price_as_of) out.push("price_without_date");
  }
  if (Number.isFinite(t(r.price_as_of)) && t(r.price_as_of) > now) out.push("price_date_in_future");
  if (!r.ytm_as_of) out.push("yield_date_missing");
  else if (Number.isFinite(t(r.ytm_as_of)) && t(r.ytm_as_of) > now) out.push("yield_date_in_future");
  if (r.maturity && Number.isFinite(t(r.maturity)) && t(r.maturity) <= now) out.push("matured");
  return out;
}

/** Counts per problem over many rows, plus the same ISIN seen twice. */
export function summarise(rows: CopyRow[], now = Date.now()): { rows: number; duplicateIsins: number; perIssue: Partial<Record<CopyIssue, number>> } {
  const seen = new Set<string>();
  let dup = 0;
  const perIssue: Partial<Record<CopyIssue, number>> = {};
  for (const r of rows) {
    if (r.isin) { if (seen.has(r.isin)) dup++; else seen.add(r.isin); }
    for (const i of checkRow(r, now)) perIssue[i] = (perIssue[i] ?? 0) + 1;
  }
  return { rows: rows.length, duplicateIsins: dup, perIssue };
}
