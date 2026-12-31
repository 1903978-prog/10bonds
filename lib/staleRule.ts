// THE one stale rule of the site (owner decision 31 Dec 2026: the bond copy from lm-op-model is WEEKLY, written on Mondays).
// Whole calendar days. Why 8: a copy written on a Monday must still count as fresh until the next Monday's run (7 days), plus 1 day of margin
// for a late run. So a healthy weekly cycle never raises the alarm, and a missed Monday copy raises it from the Wednesday morning check
// (the daily data watch runs 07:30 UTC and counts whole days). Every stale test reads this one number:
//   - lib/dataHealth.ts       the alarm: newest yield in the copy is older than this many days (against now)
//   - lib/portfolioSpec.ts    priceStale(): a bond's yield date is more than this many days behind the newest in the copy (site, BES, risk premium, net spread)
//   - lib/priceIntegrity.ts   a price's own date is more than this many days behind the newest yield
//   - lib/bonds.ts            the admin counters "older than the rule"
// No imports, so client code (Finder) can use it without pulling in server modules.
export const STALE_DAYS = 8;
