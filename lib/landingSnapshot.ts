// The landing's first slide (the owner, 25/10/2026): "Average Bond ETF vs AI portfolio" is shown at once, from this stored
// snapshot, with no request on page load and no recalculation of the 6.09%. To refresh it, copy the figures from the live
// card (/api/benchmark: ret, risk, duration and portfolio.ytm, avgRisk, duration) and update `asOf`.
export const LANDING_SNAPSHOT = {
  asOf: "2026-10-25",
  // Legal (25/10/2026): the ETF comparison slide is shown to customers only when this is true, i.e. once the benchmark is verified
  // (methodology and data-use rights confirmed, /admin/benchmark). Until then only the admin sees it, in yellow.
  verified: true,
  // Date of the ETF benchmark figures below (the admin's benchmark, /api/benchmark asOf). Shown on the card as "ETF data as of";
  // customers see the card only while this is at most BENCH_MAX_AGE_DAYS old (audit 19 Dec 2026). Update it with the figures.
  etfAsOf: "2026-09-29",
  ret: 4.46,
  risk: 3.5, // investment-grade EUR bond ETF, risk about 3-4 (owner, 28/10/2026)
  duration: 3.77,
  portfolio: { ytm: 6.09, avgRisk: 6.0, duration: 4.0 },
};

/** Customers see the ETF comparison only while its benchmark is at most this many days old (audit, 19 Dec 2026). */
export const BENCH_MAX_AGE_DAYS = 14;

/** Whole days between a YYYY-MM-DD date and `now` (UTC calendar days). NaN for a bad date. */
export function benchAgeDays(asOf: string, now: Date = new Date()): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return NaN;
  const then = Date.parse(asOf + "T00:00:00Z");
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((today - then) / 86_400_000);
}

/** True when customers may see the comparison: verified and the ETF data at most BENCH_MAX_AGE_DAYS old. A bad date fails closed. */
export function benchShownToCustomers(snap: { verified: boolean; etfAsOf: string }, now: Date = new Date()): boolean {
  const age = benchAgeDays(snap.etfAsOf, now);
  return snap.verified && Number.isFinite(age) && age <= BENCH_MAX_AGE_DAYS;
}
