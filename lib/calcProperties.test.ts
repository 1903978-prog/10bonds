import { describe, expect, it } from "vitest";
import { cleanPriceFromYield, yieldFromCleanPrice } from "./bondPrice";
import { accrued, dirtyPrice, modifiedDuration, yieldFromClean, yieldToWorst } from "./yieldCalc";
import { curveYield, grossSpreadBp } from "./bes/math";
import { expectedLoss, cumulativeDefault } from "./expectedLoss";
import { riskPay } from "./riskPay";
import { DEFAULT_RATES, DEFAULT_YEARS } from "./seo/defaultRates";

// Financial-correctness property tests (calc QA 01 Jan 2027, docs/calc-qa-01-jan-2027.md). The reference below is written independently of the
// repo's code: a plain ICMA ACT/ACT schedule built by stepping whole periods back from maturity, closed forms for zero coupon and par.
const DAY = 86_400_000;
const ms = (s: string) => Date.parse(`${s}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const back = (mat: string, months: number) => { const d = new Date(ms(mat)); d.setUTCMonth(d.getUTCMonth() - months); return d.getTime(); }; // safe for days 1-28
function ref(c: number, f: number, mat: string, settle: string, y: number) {
  const s = ms(settle); let k = 0; while (back(mat, (12 / f) * k) > s) k++;
  const prev = back(mat, (12 / f) * k), next0 = back(mat, (12 / f) * (k - 1)), w = (next0 - s) / (next0 - prev);
  let pv = 0, wt = 0;
  for (let i = 0; i < k; i++) { const cf = c / f + (i === k - 1 ? 100 : 0), t = w + i, v = cf / Math.pow(1 + y / f, t); pv += v; wt += (t / f) * v; }
  const acc = (c / f) * (1 - w);
  return { dirty: pv, clean: pv - acc, acc, mod: wt / pv / (1 + y / f) };
}
const grid: { c: number; f: 1 | 2 | 4; mat: string; settle: string; y: number }[] = [];
for (const c of [0, 0.5, 3, 6, 11]) for (const f of [1, 2, 4] as const) for (const mat of ["2027-05-15", "2028-08-10", "2031-03-05", "2036-11-20", "2056-02-14"]) for (const settle of ["2026-12-30", "2027-01-15", "2028-02-29"]) for (const y of [-0.004, 0.02, 0.07]) {
  if (ms(mat) - ms(settle) > 20 * DAY) grid.push({ c, f, mat, settle, y });
}

describe("yieldCalc agrees with an independent ICMA reference (no end-of-month maturities)", () => {
  it("price, accrued, yield round trip and modified duration over a grid", () => {
    expect(grid.length).toBeGreaterThan(300);
    for (const g of grid) {
      const r = ref(g.c, g.f, g.mat, g.settle, g.y), b = { coupon: g.c, freq: g.f, maturity: g.mat };
      expect(dirtyPrice(b, g.settle, g.y)).toBeCloseTo(r.dirty, 8);
      expect(Math.abs(accrued(b, g.settle) - r.acc)).toBeLessThan(1e-9);
      expect(Math.abs(yieldFromClean(b, g.settle, r.clean)! - g.y) * 1e4).toBeLessThan(0.01); // basis points
      expect(Math.abs(modifiedDuration(b, g.settle, g.y) - r.mod)).toBeLessThan(0.01); // years
    }
  });
  it("property: a higher price always means a lower yield", () => {
    for (const g of grid.filter((_, i) => i % 7 === 0)) {
      const b = { coupon: g.c, freq: g.f, maturity: g.mat };
      const ys = [80, 90, 95, 100, 105, 115].map((p) => yieldFromClean(b, g.settle, p)).filter((y): y is number => y !== null);
      for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThan(ys[i - 1]);
    }
  });
  it("closed forms: zero coupon, and a par bond yields its coupon on a coupon date", () => {
    for (const f of [1, 2, 4] as const) {
      const b = { coupon: 0, freq: f, maturity: "2031-06-15" };
      const y = yieldFromClean(b, "2026-06-15", 80)!;
      expect(100 / Math.pow(1 + y / f, 5 * f)).toBeCloseTo(80, 6); // 5 whole years from a coupon date
      const par = { coupon: 4.8, freq: f, maturity: "2031-06-15" };
      expect(yieldFromClean(par, "2026-06-15", 100)!).toBeCloseTo(0.048, 9);
    }
  });
  it("yield to worst never exceeds yield to maturity and equals it with no calls", () => {
    const b = { coupon: 6, freq: 1 as const, maturity: "2034-01-15" };
    const none = yieldToWorst(b, "2026-01-15", 101, [])!;
    expect(none.ytw).toBeCloseTo(none.ytm, 12);
    const withCall = yieldToWorst(b, "2026-01-15", 112, [{ date: "2029-01-15", price: 100 }])!;
    expect(withCall.ytw).toBeLessThanOrEqual(withCall.ytm);
  });
});

describe("bondPrice (the site's yield-from-price: one coupon a year, ACT/365)", () => {
  const today = new Date("2026-12-30T00:00:00Z");
  it("property: higher price -> lower yield; higher yield -> lower price", () => {
    for (const [c, mat] of [[0, "2029-03-01"], [2.5, "2032-12-01"], [6, "2040-09-01"], [-0, "2027-10-15"]] as [number, string][]) {
      const ys = [70, 85, 95, 100, 104, 115].map((p) => yieldFromCleanPrice(c, mat, p, today)).filter((y): y is number => y !== null);
      for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThan(ys[i - 1]);
      const ps = [-1, 0, 2, 5, 9].map((y) => cleanPriceFromYield(c, mat, y, today)!);
      for (let i = 1; i < ps.length; i++) expect(ps[i]).toBeLessThan(ps[i - 1]);
    }
  });
  it("closed form: an annual zero coupon is 100 / (1+y)^(days/365)", () => {
    for (const y of [-0.5, 0, 1.5, 4, 9]) {
      const mat = "2031-12-30", t = (ms(mat) - ms("2026-12-30")) / (365 * DAY);
      expect(cleanPriceFromYield(0, mat, y, today)!).toBeCloseTo(100 / Math.pow(1 + y / 100, t), 2);
    }
  });
  it("par bond yields about its coupon (annual coupon on the anniversary, within 1 bp)", () => {
    const d = new Date("2027-03-01T00:00:00Z"); // 2028-03-01 maturity is a 366-day year away: the ACT/365 convention costs a fraction of a bp
    expect(Math.abs(yieldFromCleanPrice(3.4, "2031-03-01", 100, d)! - 3.4)).toBeLessThan(0.01);
    expect(Math.abs(yieldFromCleanPrice(0.9, "2030-08-01", 100, new Date("2026-08-01T00:00:00Z"))! - 0.9)).toBeLessThan(0.01);
  });
  it("round trip price -> yield -> price", () => {
    for (const y of [-0.3, 1, 3.7, 8]) {
      const p = cleanPriceFromYield(3, "2033-05-20", y, today)!;
      expect(Math.abs(yieldFromCleanPrice(3, "2033-05-20", p, today)! - y)).toBeLessThan(0.01);
    }
  });
  // KNOWN GAP (calc QA 01 Jan 2027, proposal P1 in docs/calc-qa-01-jan-2027.md): the site treats every coupon as annual. For a semi-annual bond
  // the price it derives from the feed's yield is ~0.4 points below the semi-annual ICMA price. This pins today's behaviour so any fix is deliberate:
  // when Livio approves P1, replace the two expectations with ~0 differences.
  it("KNOWN GAP P1: a 5.5% semi-annual bond is priced ~0.2-0.6 points low by the one-coupon-a-year model", () => {
    const b = { coupon: 5.5, freq: 2 as const, maturity: "2034-06-15" };
    const yEff = 6; // feed yield convention: annual effective
    const yStated = 2 * (Math.sqrt(1 + yEff / 100) - 1);
    const good = dirtyPrice(b, "2026-12-30", yStated) - accrued(b, "2026-12-30");
    const site = cleanPriceFromYield(5.5, "2034-06-15", yEff, today)!;
    expect(good - site).toBeGreaterThan(0.2);
    expect(good - site).toBeLessThan(0.6);
  });
});

describe("spread, expected loss and risk pay", () => {
  it("curve spread: linear interpolation, no extrapolation, spread in bp", () => {
    const curve = [{ years: 1, ytm: 2 }, { years: 5, ytm: 3 }, { years: 10, ytm: 3.5 }];
    expect(curveYield(curve, 3)!).toBeCloseTo(2.5, 12);
    expect(curveYield(curve, 7.5)!).toBeCloseTo(3.25, 12);
    expect(curveYield(curve, 0.5)).toBeNull();
    expect(curveYield(curve, 11)).toBeNull();
    expect(grossSpreadBp(3.85, 2.9)).toBeCloseTo(95, 9);
  });
  it("expected loss = cumulative default / years x LGD, read linearly between the table's years", () => {
    for (const notch of [0, 5, 9, 12, 15]) {
      const row = DEFAULT_RATES[notch][2], ys = DEFAULT_YEARS as readonly number[];
      for (const t of [1, 2, 4, 6, 8.5, 12, 15]) {
        let i = ys.findIndex((y) => t <= y), cum: number;
        if (ys[i] === t) cum = row[i]; else cum = row[i - 1] + ((row[i] - row[i - 1]) * (t - ys[i - 1])) / (ys[i] - ys[i - 1]);
        expect(cumulativeDefault(notch, t)).toBeCloseTo(cum, 9);
        expect(expectedLoss(notch, t, 0.6)).toBeCloseTo((cum / t) * 0.6, 9);
      }
    }
  });
  it("property: riskier notch never has a lower default chance; longer horizon never a lower cumulative chance", () => {
    for (const t of [1, 3, 7, 10, 15]) for (let n = 1; n < 18; n++) expect(cumulativeDefault(n, t)).toBeGreaterThanOrEqual(cumulativeDefault(n - 1, t) - 1e-12);
    for (const n of [3, 9, 14]) for (let t = 2; t <= 15; t++) expect(cumulativeDefault(n, t)).toBeGreaterThanOrEqual(cumulativeDefault(n, t - 1) - 1e-12);
  });
  it("risk pay: loss bp = (cumulative % / years) x LGD x 100; ratio and net follow from the spread", () => {
    const r = riskPay(180, 12, 6, 0.6)!; // 12% over 6 years = 2% a year x 60% = 1.2% = 120 bp
    expect(r.lossBp).toBeCloseTo(120, 9);
    expect(r.ratio).toBeCloseTo(1.5, 9);
    expect(r.net).toBeCloseTo(60, 9);
    expect(riskPay(null, 12, 6)).toBeNull();
    expect(riskPay(100, 0, 6)!.ratio).toBeNull();
  });
});
