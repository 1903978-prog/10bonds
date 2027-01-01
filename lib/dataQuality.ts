// Read-only data-quality checks on the bond copy (public.public_bonds) and the tables that point at it (W23, 01 Jan 2027).
// Pure functions on rows already read: no database, no writes, nothing is repaired. Used by scripts/data-quality.ts and the tests.
// Fixes 14 and 15 of docs/kpi-lineage-01-jan-2027.md. Report: docs/data-quality-01-jan-2027.md.
import { yieldFromClean } from "./yieldCalc";
import { spreadBp, type BundPt } from "./bundSpread";
import { issuerId, issuerLabel, variantGroups } from "./vocab";

export type QRow = {
  isin: string; issuer: string | null; currency: string | null; coupon: number | null; maturity: string | null; gross_ytm: number | null;
  modified_duration: number | null; spread_bund_bp: number | null; ytm_as_of: string | null; price_as_of: string | null;
  clean_price: number | null; coupon_frequency: number | null; inflation_linked?: boolean | null;
};
export type Finding = { isin: string; detail: string; size: number };
export type CheckResult = { checked: number; flagged: number; skipped: Record<string, number>; worst: Finding[]; byCurrency?: Record<string, { checked: number; flagged: number }>; byDateBasis?: Record<"price_date" | "yield_date", { checked: number; flagged: number }> };

export const TOL = { yieldBp: 15, spreadBp: 25, dateDays: 3, examples: 10 } as const;
const DAY = 86_400_000;
const ts = (v: string | null) => (v ? Date.parse(v) : NaN);
const day = (v: string | null) => (v ? v.slice(0, 10) : "");
const top = (f: Finding[], n = TOL.examples) => [...f].sort((a, b) => b.size - a.size || a.isin.localeCompare(b.isin)).slice(0, n);
const freqOf = (f: number | null): 1 | 2 | 4 | null => (f === 1 || f === 2 || f === 4 ? f : null);

/** Yield (%) recomputed from the stored clean price on the price date, with the row's coupon frequency (annual when unknown: the repo's default). */
export function recomputedYield(r: QRow, freqOverride?: 1 | 2 | 4): { y: number; freq: 1 | 2 | 4; assumed: boolean } | { skip: string } {
  if (r.inflation_linked) return { skip: "inflation_linked" }; // the quoted yield is a real yield on an index-adjusted principal: price alone cannot reproduce it
  if (r.clean_price == null || !(r.clean_price > 0)) return { skip: "no_price" };
  if (r.coupon == null || !r.maturity) return { skip: "no_coupon_or_maturity" };
  const settle = day(r.price_as_of) || day(r.ytm_as_of);
  if (!settle) return { skip: "no_date" };
  const known = freqOf(r.coupon_frequency);
  const freq = freqOverride ?? known ?? 1;
  const y = yieldFromClean({ coupon: r.coupon, freq, maturity: day(r.maturity) }, settle, r.clean_price);
  if (y === null) return { skip: "no_solution" };
  return { y: y * 100, freq, assumed: known === null };
}

/** (a) stored gross_ytm against the yield recomputed from clean_price. Gap in bp; flagged beyond the tolerance. */
export function checkYieldVsPrice(rows: QRow[], tolBp: number = TOL.yieldBp): CheckResult & { explainedBySemiAnnual: number } {
  const skipped: Record<string, number> = {};
  const byCurrency: Record<string, { checked: number; flagged: number }> = {};
  const byDateBasis = { price_date: { checked: 0, flagged: 0 }, yield_date: { checked: 0, flagged: 0 } }; // which date the price was settled on: its own, or (when missing) the yield date
  const flagged: Finding[] = [];
  let checked = 0, explained = 0;
  for (const r of rows) {
    if (r.gross_ytm == null) { skipped.no_stored_yield = (skipped.no_stored_yield ?? 0) + 1; continue; }
    const c = recomputedYield(r);
    if ("skip" in c) { skipped[c.skip] = (skipped[c.skip] ?? 0) + 1; continue; }
    checked++;
    const cur = r.currency ?? "?";
    const b = (byCurrency[cur] ??= { checked: 0, flagged: 0 });
    b.checked++;
    const basis = byDateBasis[r.price_as_of ? "price_date" : "yield_date"];
    basis.checked++;
    const gap = (r.gross_ytm - c.y) * 100;
    if (Math.abs(gap) > tolBp) {
      b.flagged++; basis.flagged++;
      if (c.freq === 1) { const s = recomputedYield(r, 2); if (!("skip" in s) && Math.abs((r.gross_ytm - s.y) * 100) <= tolBp) explained++; }
      flagged.push({ isin: r.isin, size: Math.abs(gap), detail: `stored ${r.gross_ytm.toFixed(3)} %, from price ${c.y.toFixed(3)} % (freq ${c.freq}${c.assumed ? " assumed" : ""}), gap ${gap.toFixed(0)} bp, ${cur}` });
    }
  }
  return { checked, flagged: flagged.length, skipped, worst: top(flagged), byCurrency, byDateBasis, explainedBySemiAnnual: explained };
}

/** (b) stored spread_bund_bp against the app's own spread (spreadBp on the Bund curve, at the stored duration). */
export function checkSpread(rows: QRow[], curve: BundPt[], tolBp: number = TOL.spreadBp): CheckResult {
  const skipped: Record<string, number> = {};
  const flagged: Finding[] = [];
  let checked = 0;
  for (const r of rows) {
    if (r.spread_bund_bp == null) { skipped.no_stored_spread = (skipped.no_stored_spread ?? 0) + 1; continue; }
    const mine = spreadBp(curve, r.gross_ytm, r.modified_duration);
    if (mine === null) { skipped.no_app_spread = (skipped.no_app_spread ?? 0) + 1; continue; }
    checked++;
    const gap = r.spread_bund_bp - mine;
    if (Math.abs(gap) > tolBp) flagged.push({ isin: r.isin, size: Math.abs(gap), detail: `stored ${r.spread_bund_bp.toFixed(0)} bp, app ${mine} bp, gap ${gap.toFixed(0)} bp` });
  }
  return { checked, flagged: flagged.length, skipped, worst: top(flagged) };
}

/** (c) yield date older than the price date while the stored yield already matches the newest price (the date is stale, the value is not). */
export function checkDates(rows: QRow[], tolBp: number = TOL.yieldBp, days: number = TOL.dateDays): CheckResult & { yieldDateOlderThanPrice: number; yieldDateMissing: number } {
  const skipped: Record<string, number> = {};
  const flagged: Finding[] = [];
  let checked = 0, older = 0, missing = 0;
  for (const r of rows) {
    if (r.price_as_of == null || r.clean_price == null) { skipped.no_price_date = (skipped.no_price_date ?? 0) + 1; continue; }
    if (r.ytm_as_of == null) { missing++; skipped.no_yield_date = (skipped.no_yield_date ?? 0) + 1; continue; }
    checked++;
    const lag = (ts(r.price_as_of) - ts(r.ytm_as_of)) / DAY;
    if (!(lag > days)) continue;
    older++;
    const c = recomputedYield(r);
    if ("skip" in c || r.gross_ytm == null) continue;
    const gap = Math.abs(r.gross_ytm - c.y) * 100;
    if (gap <= tolBp) flagged.push({ isin: r.isin, size: lag, detail: `yield date ${day(r.ytm_as_of)} is ${lag.toFixed(0)} days before price date ${day(r.price_as_of)}, yet the yield matches the price (gap ${gap.toFixed(0)} bp)` });
  }
  return { checked, flagged: flagged.length, skipped, worst: top(flagged), yieldDateOlderThanPrice: older, yieldDateMissing: missing };
}

export type OrphanResult = Record<string, { rows: number; orphanRows: number; orphanIsins: number; examples: string[] }>;
/** (d) ISINs in child tables that are not in bond_codes. `tables` maps table name to the ISIN of every row (or a distinct list with counts in `counts`). */
export function checkOrphans(tables: Record<string, { isin: string; n?: number }[]>, codes: Set<string>): OrphanResult {
  const out: OrphanResult = {};
  for (const [t, rows] of Object.entries(tables)) {
    const orphan = new Map<string, number>();
    let total = 0, orphanRows = 0;
    for (const r of rows) {
      const n = r.n ?? 1;
      total += n;
      if (!codes.has(r.isin)) { orphanRows += n; orphan.set(r.isin, (orphan.get(r.isin) ?? 0) + n); }
    }
    out[t] = { rows: total, orphanRows, orphanIsins: orphan.size, examples: [...orphan].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TOL.examples).map(([i, n]) => `${i} (${n} rows)`) };
  }
  return out;
}

const looseKey = (raw: string | null) => (issuerLabel(raw) ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/(group|holding|holdings|international|bank|banque|banco)$/, "");

/** (e) duplicate ISINs, same terms under two ISINs, and issuer names that read the same or nearly the same. */
export function checkDuplicates(rows: QRow[]) {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.isin, (seen.get(r.isin) ?? 0) + 1);
  const dupIsins = [...seen].filter(([, n]) => n > 1).map(([isin, n]) => ({ isin, detail: `ISIN appears ${n} times`, size: n }));
  const terms = new Map<string, string[]>();
  for (const r of rows) {
    const k = [issuerId(r.issuer) ?? "", r.currency, r.coupon, day(r.maturity)].join("|");
    if (!issuerId(r.issuer) || r.coupon == null || !r.maturity) continue;
    terms.set(k, [...(terms.get(k) ?? []), r.isin]);
  }
  const sameTerms = [...terms].filter(([, v]) => new Set(v).size > 1).map(([k, v]) => ({ isin: v[0], detail: `same issuer/currency/coupon/maturity (${k.replace(/\|/g, " / ")}) under ${new Set(v).size} ISINs: ${[...new Set(v)].slice(0, 4).join(", ")}`, size: new Set(v).size }));
  const spelling = variantGroups(rows.map((r) => r.issuer), issuerId);
  const loose = new Map<string, Set<string>>();
  for (const r of rows) { const k = looseKey(r.issuer); if (k) { const s = loose.get(k) ?? new Set(); s.add(issuerId(r.issuer) ?? ""); loose.set(k, s); } }
  const near = [...loose].filter(([, s]) => s.size > 1).map(([k, s]) => ({ key: k, issuers: [...s].sort() }));
  return { rows: rows.length, duplicateIsins: dupIsins.length, sameTermsUnderTwoIsins: sameTerms.length, spellingVariantGroups: spelling.length, nearDuplicateIssuerGroups: near.length,
    worst: { duplicateIsins: top(dupIsins), sameTerms: top(sameTerms), spelling: spelling.slice(0, TOL.examples), near: near.slice(0, TOL.examples) } };
}

export type Implausible = "yield_missing" | "yield_negative" | "yield_above_25" | "matured_still_listed" | "coupon_out_of_range" | "duration_above_maturity" | "duration_missing_or_not_positive";
/** (f) null or implausible values, counted per rule. */
export function checkImplausible(rows: QRow[], now: number = Date.now()): { rows: number; flagged: number; perRule: Record<Implausible, number>; worst: Record<Implausible, Finding[]> } {
  const per: Record<Implausible, Finding[]> = { yield_missing: [], yield_negative: [], yield_above_25: [], matured_still_listed: [], coupon_out_of_range: [], duration_above_maturity: [], duration_missing_or_not_positive: [] };
  const bad = new Set<string>();
  const add = (k: Implausible, r: QRow, detail: string, size: number) => { per[k].push({ isin: r.isin, detail, size }); bad.add(r.isin + "#" + rows.indexOf(r)); };
  rows.forEach((r) => {
    if (r.gross_ytm == null) add("yield_missing", r, "no stored yield", 1);
    else if (r.gross_ytm < 0) add("yield_negative", r, `yield ${r.gross_ytm} %`, -r.gross_ytm);
    else if (r.gross_ytm > 25) add("yield_above_25", r, `yield ${r.gross_ytm} %`, r.gross_ytm);
    const m = ts(r.maturity);
    if (Number.isFinite(m) && m <= now) add("matured_still_listed", r, `matured ${day(r.maturity)}`, (now - m) / DAY);
    if (r.coupon != null && (r.coupon < 0 || r.coupon > 20)) add("coupon_out_of_range", r, `coupon ${r.coupon}`, Math.abs(r.coupon));
    if (r.modified_duration == null || !(r.modified_duration > 0)) add("duration_missing_or_not_positive", r, `duration ${r.modified_duration}`, 1);
    else if (Number.isFinite(m) && m > now) {
      const years = (m - now) / (365.25 * DAY);
      if (r.modified_duration > years + 0.1) add("duration_above_maturity", r, `duration ${r.modified_duration.toFixed(2)} > ${years.toFixed(2)} years to maturity`, r.modified_duration - years);
    }
  });
  const perRule = Object.fromEntries(Object.entries(per).map(([k, v]) => [k, v.length])) as Record<Implausible, number>;
  const worst = Object.fromEntries(Object.entries(per).map(([k, v]) => [k, top(v)])) as Record<Implausible, Finding[]>;
  return { rows: rows.length, flagged: bad.size, perRule, worst };
}

/** Data consistency score 0-10: 10 minus ten times the weighted share of rows that fail the six checks. Unmeasured checks cap the score at 7. */
export function consistencyScore(p: { yieldRate: number | null; spreadRate: number | null; dateRate: number | null; orphanRate: number | null; duplicateRate: number | null; implausibleRate: number | null }): { score: number; capped: boolean } {
  const w = { yieldRate: 0.25, spreadRate: 0.15, dateRate: 0.15, orphanRate: 0.15, duplicateRate: 0.1, implausibleRate: 0.2 } as const;
  let s = 0, capped = false;
  for (const k of Object.keys(w) as (keyof typeof w)[]) { const v = p[k]; if (v === null) capped = true; else s += w[k] * Math.min(1, Math.max(0, v)); }
  const score = Math.round((10 - 10 * s) * 10) / 10;
  return { score: capped ? Math.min(7, score) : score, capped };
}
