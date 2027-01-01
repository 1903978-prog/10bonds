// THE one source of the risk score mapping (KPI lineage conflict C9). No imports, so client code (lib/limits.ts, Finder) can use it.
// Notch -> risk score, notch 0 = AAA ... 20 = CC/C (S&P scale, lib/ratings.ts):
// AAA 1; AA+..AA- 2; A+..A- 3; BBB+ 4; BBB 5; BBB- 6; BB+..BB- 7; B+..B- 8; CCC+..CCC- 9; CC, C 10.
// lib/ratings.ts derives from this array; the literal in lib/limits.ts is guarded by a test (lib/kpiLineage.test.ts).
export const RISK_BY_NOTCH: readonly number[] = [1, 2, 2, 2, 3, 3, 3, 4, 5, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10];

/** Weakest notch whose risk score is at most `risk` (the filter "highest risk accepted"). Returns 0 when none. */
export function maxNotchOfRiskIn(table: readonly number[], risk: number): number {
  let last = 0;
  table.forEach((r, n) => { if (r <= risk) last = n; });
  return last;
}

/** Per risk level 1..10 (index = level - 1): the weakest notch inside that level. lib/limits.ts (RED path, browser-safe, no imports) still keeps its own literal copy; lib/kpiLineage.test.ts fails if it ever differs from this. */
export const MAX_NOTCH_BY_RISK: readonly number[] = Array.from({ length: 10 }, (_, i) => maxNotchOfRiskIn(RISK_BY_NOTCH, i + 1));

/** Per risk level 1..10: the notch downstream maths use for a 10bonds.com score of that level = the middle of its band (lower middle when the band has an even count). */
export const NOTCH_OF_LR_RISK: readonly number[] = Array.from({ length: 10 }, (_, i) => {
  const notches = RISK_BY_NOTCH.flatMap((r, n) => (r === i + 1 ? [n] : []));
  return notches[Math.floor((notches.length - 1) / 2)];
});
