import { describe, expect, it } from "vitest";
import { accrued, dirtyPrice, modifiedDuration, yieldFromClean, yieldToWorst } from "./yieldCalc";
import { riskPay } from "./riskPay";
import { cumulativeDefault, expectedLoss, listLifeLoss, listLossChance } from "./expectedLoss";

// Correctness checks against figures worked out by hand on paper (W10, 31 Dec 2026). Coupons are % of 100.
const b = (coupon: number, maturity: string, freq: 1 | 2 | 4 = 1) => ({ coupon, freq, maturity });

describe("hand-computed yield figures", () => {
  it("accrued interest part-way through a period: 4% semi-annual, 90 of 181 days = 2 x 90/181", () => {
    // Previous coupon 15 Jan 2026, next 15 Jul 2026 (31+28+31+30+31+30 = 181 days); settle 15 Apr 2026 (90 days in).
    expect(accrued(b(4, "2028-01-15", 2), "2026-04-15")).toBeCloseTo((2 * 90) / 181, 10);
  });
  it("modified duration of a 2-year 5% annual bond at 5%: Macaulay (4.7619 + 190.4762)/100 = 1.952381, / 1.05 = 1.859410", () => {
    expect(modifiedDuration(b(5, "2028-01-15"), "2026-01-15", 0.05)).toBeCloseTo(1.85941, 4);
  });
  it("dirty price of that bond at 6%: 5/1.06 + 105/1.06^2 = 98.1665", () => {
    expect(dirtyPrice(b(5, "2028-01-15"), "2026-01-15", 0.06)).toBeCloseTo(5 / 1.06 + 105 / 1.1236, 8);
  });
  it("yield to worst: a 5% bond at 102 callable at par in one year is called, 105/102 - 1 = 2.941%", () => {
    const r = yieldToWorst(b(5, "2031-01-15"), "2026-01-15", 102, [{ date: "2027-01-15", price: 100 }])!;
    expect(r.to).toBe("2027-01-15");
    expect(r.ytw).toBeCloseTo(105 / 102 - 1, 8);
    expect(r.ytm).toBeGreaterThan(r.ytw);
  });
  it("yield to worst: a discount bond is never called below its maturity yield", () => {
    const r = yieldToWorst(b(5, "2031-01-15"), "2026-01-15", 95, [{ date: "2028-01-15", price: 100 }])!;
    expect(r.to).toBe("maturity");
    expect(r.ytw).toBeCloseTo(r.ytm, 12);
  });
  it("edge cases give no yield instead of a wrong number", () => {
    expect(yieldFromClean(b(5, "2026-01-15"), "2026-01-15", 100)).toBeNull(); // matures on the settlement day
    expect(yieldFromClean(b(5, "2025-01-15"), "2026-01-15", 100)).toBeNull(); // already matured
    expect(yieldFromClean(b(5, "2031-01-15"), "2026-01-15", 1e-6)).toBeNull(); // no yield below 500%
  });
});

describe("hand-computed risk figures", () => {
  it("Risk Pay, Livio's Renault example: 77 bp spread, 0.14% a year, 60% loss = 8.4 bp, 9.17x, net +68.6 bp", () => {
    const r = riskPay(77, 0.7, 5)!; // 0.7% over 5 years = 0.14% a year
    expect(r.lossBp).toBeCloseTo(8.4, 10);
    expect(r.ratio).toBeCloseTo(77 / 8.4, 10);
    expect(r.net).toBeCloseTo(68.6, 10);
  });
  it("Risk Pay edge cases: no spread, no horizon, zero default chance", () => {
    expect(riskPay(null, 1, 5)).toBeNull();
    expect(riskPay(50, 1, 0)).toBeNull();
    expect(riskPay(50, 1, -2)).toBeNull();
    expect(riskPay(50, null, 5)).toBeNull();
    expect(riskPay(50, 0, 5)).toEqual({ ratio: null, net: 50, lossBp: 0 });
  });
  it("chance of a loss on a list: two bonds at 10% and 20% = 1 - 0.9 x 0.8 = 28%", () => {
    expect(listLossChance([10, 20])).toBeCloseTo(28, 10);
    expect(listLossChance([])).toBe(0);
  });
  it("expected loss of a list: (10 x 0.6 + 20 x 0.9) / 2 = 12; empty list 0; 60% when no loss rates are given", () => {
    expect(listLifeLoss([10, 20], [0.6, 0.9])).toBeCloseTo(12, 10);
    expect(listLifeLoss([10, 20])).toBeCloseTo(9, 10);
    expect(listLifeLoss([])).toBe(0);
  });
  it("expected loss per year = cumulative default / years x loss rate; horizons under one year count as one year", () => {
    expect(expectedLoss(9, 10)).toBeCloseTo((cumulativeDefault(9, 10) / 10) * 0.6, 10);
    expect(expectedLoss(9, 0.5)).toBeCloseTo(expectedLoss(9, 1), 12);
    expect(expectedLoss(9, 5, 0.9)).toBeCloseTo((cumulativeDefault(9, 5) / 5) * 0.9, 10);
  });
  it("default chance never falls with time and never passes 100%", () => {
    for (const notch of [0, 5, 9, 12, 15, 17]) {
      let prev = -1;
      for (const y of [0, 1, 2, 5, 10, 15, 20, 30, 50]) {
        const c = cumulativeDefault(notch, y);
        expect(c).toBeGreaterThanOrEqual(prev);
        expect(c).toBeLessThanOrEqual(100);
        prev = c;
      }
    }
  });
});
