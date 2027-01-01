// Fixed fixture + pure snapshot of the KPI functions (W22, KPI lineage 01 Jan 2027). Used by lib/kpiLineage.test.ts.
// No clock, no database: every value is a function of the fixture below, so a before/after comparison proves "number-neutral".
import { bondLossChance, cumulativeDefault, expectedLoss, listLifeLoss, lossAdjustedYield } from "./expectedLoss";
import { annualEquivalentPd, annualLossBp } from "./bes/math";
import { spreadBp } from "./bundSpread";
import { RISK_LEVELS, riskLevel } from "./limits";
import { bondNotch, bondRisk, maxNotchOfRisk, riskBand, riskOfLr, riskOfNotch } from "./ratings";
import { riskPay } from "./riskPay";

type Fx = { ratingResolved: string | null; ratingSp: string | null; ratingMoodys: string | null; ratingFitch: string | null; lrScore: number | null; seniority: string | null };
const mk = (o: Partial<Fx>): Fx => ({ ratingResolved: null, ratingSp: null, ratingMoodys: null, ratingFitch: null, lrScore: null, seniority: null, ...o });

/** Bonds across every rating route: 10bonds score (all ten levels and edges), single agency, mixed agencies, Moody's-only, D, unrated, seniority. */
export const FIXTURE_BONDS: Fx[] = [
  ...[0, 5, 9.99, 10, 19.9, 20, 29.5, 35, 40, 49.9, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 99.99, 100].map((lrScore) => mk({ lrScore })),
  ...["AAA", "AA+", "AA", "AA-", "A+", "A", "A-", "BBB+", "BBB", "BBB-", "BB+", "BB", "BB-", "B+", "B", "B-", "CCC+", "CCC", "CCC-", "CC", "C", "D", "SD"].map((g) => mk({ ratingSp: g })),
  ...["Aaa", "Aa2", "A3", "Baa1", "Baa3", "Ba2", "B1", "Caa1", "Ca", "C"].map((g) => mk({ ratingMoodys: g })),
  mk({ ratingSp: "A", ratingMoodys: "Baa2", ratingFitch: "BBB+" }),
  mk({ ratingSp: "BBB-", ratingFitch: "BB" }),
  mk({ ratingSp: "AA", seniority: "subordinated" }),
  mk({ ratingSp: "BBB", seniority: "senior non-preferred" }),
  mk({ ratingSp: "CC", seniority: "subordinated" }),
  mk({}),
  mk({ lrScore: 72.5, ratingSp: "B" }),
];

const YEARS = [0.5, 1, 2.62, 3, 5, 7.5, 10, 15, 20, 27.8];
const YTMS = [0.5, 2.4, 3.4, 5, 8.2, 12];

export function kpiSnapshot() {
  const notches = Array.from({ length: 22 }, (_, i) => i);
  return {
    riskOfNotch: notches.map((n) => riskOfNotch(n)),
    riskOfNotchNull: riskOfNotch(null),
    riskOfLr: [-5, 0, 9.99, 10, 55, 99.99, 100, 250].map((x) => riskOfLr(x)),
    maxNotchOfRisk: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((r) => maxNotchOfRisk(r)),
    riskLevels: RISK_LEVELS,
    riskLevel: [-1, 0, 1, 1.4, 1.5, 5, 9.6, 10, 11, 99].map((l) => riskLevel(l)),
    riskBand: Array.from({ length: 10 }, (_, i) => riskBand(i + 1)),
    bonds: FIXTURE_BONDS.map((b) => ({ notch: bondNotch(b), risk: bondRisk(b) })),
    cumulativeDefault: notches.slice(0, 21).map((n) => YEARS.map((y) => cumulativeDefault(n, y))),
    cumulativeDefaultSov: [0, 3, 6, 9, 12, 15, 18].map((n) => YEARS.map((y) => cumulativeDefault(n, y, true))),
    bondLossChance: notches.slice(0, 21).map((n) => YEARS.map((y) => bondLossChance(n, y))),
    expectedLoss: notches.slice(0, 21).map((n) => YEARS.map((y) => expectedLoss(n, y))),
    lossAdjustedYield: notches.slice(0, 21).map((n) => YTMS.map((ytm) => YEARS.map((y) => lossAdjustedYield(ytm, n, y)))),
    listLifeLoss: [listLifeLoss([0.5, 1.2, 9.8]), listLifeLoss([0.5, 1.2, 9.8], [60, 75, 90]), listLifeLoss([])],
    // Characterisation C1: site annual loss (pct/years x LGD, in bp) next to the BES compound form, same cumulative PD.
    c1SiteVsBesAnnualLossBp: [2, 5, 10, 15, 27.8].flatMap((y) => [4, 8, 14, 18].map((n) => ({ years: y, notch: n, siteBp: expectedLoss(n, y) * 100, besBp: annualLossBp(annualEquivalentPd(cumulativeDefault(n, y) / 100, y), 0.6) }))),
    // Characterisation C2: the headline loss-adjusted yield at DURATION versus at LIFE (10-year bond, duration 8).
    c2DurationVsLife: [3, 8, 11, 14, 17].map((n) => ({ notch: n, atDuration: lossAdjustedYield(6, n, 8), atLife: lossAdjustedYield(6, n, 10) })),
    // Characterisation C3: spread read at duration 8.3 versus maturity 10 on a fixed Bund curve.
    c3SpreadAtDurationVsMaturity: (() => {
      const curve = [{ years: 2, ytm: 2.2 }, { years: 5, ytm: 2.5 }, { years: 8, ytm: 2.7 }, { years: 10, ytm: 2.9 }, { years: 30, ytm: 3.3 }];
      return { atDuration: spreadBp(curve, 4.5, 8.3), atMaturity: spreadBp(curve, 4.5, 10) };
    })(),
    riskPay: [riskPay(180, 3.4, 10), riskPay(0, 5.3, 15, 0.75), riskPay(null, 1, 5), riskPay(120, 0, 5)],
  };
}
