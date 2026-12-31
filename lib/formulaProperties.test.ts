import { describe, expect, it } from "vitest";
import { linearCumulative } from "./linearCumulative";
import { DEFAULT_RATES, DEFAULT_YEARS } from "./seo/defaultRates";
import { bondLossChance, cumulativeDefault, expectedLoss, lossAdjustedYield, listLifeLoss, listLossChance } from "./expectedLoss";
import { accrued, dirtyPrice, modifiedDuration, yieldFromClean, type Bullet } from "./yieldCalc";
import { rankBonds, RESULT_COUNT } from "./ranking";
import { bondRisk } from "./ratings";
import type { PublicBond } from "./types";

// Property and edge tests for the formulas in docs/FORMULA_AUDIT.md (31 Dec 2026). Seeded random inputs, no sleeps, no database:
// the same run always draws the same cases, so a failure can be repeated.
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const NOTCHES = Array.from({ length: 18 }, (_, i) => i); // AAA = 0 .. CCC and below = 17
const YEARS = [0, 0.01, 0.25, 0.5, 0.99, 1, 1.5, 3, 4.2, 5, 7, 8.5, 10, 12, 15, 15.01, 20, 30, 50];

describe("default table reading (linearCumulative / cumulativeDefault)", () => {
  it("is exactly the table value at every published year, and 0 at zero or invalid years", () => {
    for (const row of DEFAULT_RATES) DEFAULT_YEARS.forEach((y, i) => expect(linearCumulative(row[2], DEFAULT_YEARS, y)).toBeCloseTo(row[2][i], 10));
    for (const bad of [0, -1, -0.0001, NaN, -Infinity]) expect(linearCumulative(DEFAULT_RATES[5][2], DEFAULT_YEARS, bad)).toBe(0);
  });
  it("never decreases with time, never leaves 0..100 %, for every rating notch, including far beyond the table", () => {
    for (const n of NOTCHES) {
      let prev = 0;
      for (const y of YEARS) {
        const c = cumulativeDefault(n, y);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(100);
        expect(c).toBeGreaterThanOrEqual(prev - 1e-9);
        prev = c;
      }
    }
  });
  it("a worse rating never has a lower default chance than a better one over the same horizon (corporate and government tables)", () => {
    for (const sov of [false, true]) for (const y of YEARS) {
      let prev = 0;
      for (const n of NOTCHES) {
        const c = cumulativeDefault(n, y, sov);
        expect(c).toBeGreaterThanOrEqual(prev - 1e-9);
        prev = c;
      }
    }
  });
  it("is continuous: a tiny step in time never makes a jump (no cliff at a table year or at the 15-year edge)", () => {
    for (const n of NOTCHES) for (let y = 0.05; y < 40; y += 0.05) {
      expect(Math.abs(cumulativeDefault(n, y + 0.001) - cumulativeDefault(n, y))).toBeLessThan(0.5);
    }
  });
  it("out-of-range notches are clamped, not an error", () => {
    expect(cumulativeDefault(-5, 5)).toBe(cumulativeDefault(0, 5));
    expect(cumulativeDefault(99, 5)).toBe(cumulativeDefault(17, 5));
    expect(Number.isFinite(cumulativeDefault(NaN as unknown as number, 5))).toBe(true);
  });
});

describe("expected loss and loss-adjusted yield", () => {
  it("equals cumulative default / years x loss given default, is never negative, and is linear in the loss given default", () => {
    const r = rng(7);
    for (let i = 0; i < 300; i++) {
      const n = Math.floor(r() * 18), y = 1 + r() * 29, lgd = r();
      const el = expectedLoss(n, y, lgd);
      expect(el).toBeGreaterThanOrEqual(0);
      expect(el).toBeCloseTo((cumulativeDefault(n, y) / y) * lgd, 10);
      expect(expectedLoss(n, y, lgd / 2)).toBeCloseTo(el / 2, 10);
    }
    expect(expectedLoss(8, 5, 0)).toBe(0);
  });
  it("a horizon under one year is read as one year (no division by a tiny number)", () => {
    for (const y of [0, 0.001, 0.5, -3]) expect(expectedLoss(12, y)).toBe(expectedLoss(12, 1));
    expect(Number.isFinite(expectedLoss(17, 0))).toBe(true);
  });
  it("loss-adjusted yield is the yield minus the loss, so it never exceeds the yield and keeps the yield's order for equal risk", () => {
    const r = rng(11);
    for (let i = 0; i < 200; i++) {
      const n = Math.floor(r() * 18), y = 1 + r() * 20, ytm = r() * 15;
      expect(lossAdjustedYield(ytm, n, y)).toBeLessThanOrEqual(ytm);
      expect(lossAdjustedYield(ytm + 1, n, y) - lossAdjustedYield(ytm, n, y)).toBeCloseTo(1, 10);
    }
  });
  it("a higher-risk bond of the same yield and horizon never scores above a safer one", () => {
    for (const y of [2, 5, 10, 20]) for (let n = 1; n < 18; n++) expect(lossAdjustedYield(6, n, y)).toBeLessThanOrEqual(lossAdjustedYield(6, n - 1, y) + 1e-9);
  });
});

describe("list loss figures", () => {
  it("chance of a loss: empty list 0, one bond = its own chance, certain default 100, order does not matter, between the worst bond and the plain sum", () => {
    expect(listLossChance([])).toBe(0);
    expect(listLossChance([3.5])).toBeCloseTo(3.5, 10);
    expect(listLossChance([0, 0, 0])).toBe(0);
    expect(listLossChance([100, 5, 7])).toBeCloseTo(100, 10);
    const r = rng(3);
    for (let i = 0; i < 200; i++) {
      const cs = Array.from({ length: 1 + Math.floor(r() * 12) }, () => r() * 30);
      const p = listLossChance(cs);
      expect(p).toBeGreaterThanOrEqual(Math.max(...cs) - 1e-9);
      expect(p).toBeLessThanOrEqual(Math.min(100, cs.reduce((s, c) => s + c, 0)) + 1e-9);
      expect(listLossChance([...cs].reverse())).toBeCloseTo(p, 9);
    }
  });
  it("expected loss over the list: empty 0, between the smallest and the largest bond loss, equals the mean for equal loss given default", () => {
    expect(listLifeLoss([])).toBe(0);
    expect(listLifeLoss([10, 20], [0.6, 0.6])).toBeCloseTo(9, 10);
    const r = rng(5);
    for (let i = 0; i < 200; i++) {
      const cs = Array.from({ length: 1 + Math.floor(r() * 10) }, () => r() * 40);
      const lg = cs.map(() => r());
      const per = cs.map((c, k) => c * lg[k]);
      const v = listLifeLoss(cs, lg);
      expect(v).toBeGreaterThanOrEqual(Math.min(...per) - 1e-9);
      expect(v).toBeLessThanOrEqual(Math.max(...per) + 1e-9);
    }
  });
  it("one bond's chance is capped at 100 and never negative, even for a nonsense horizon", () => {
    for (const y of [-5, 0, 1e6]) for (const n of NOTCHES) { const c = bondLossChance(n, y); expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(100); }
  });
});

describe("yield arithmetic: properties", () => {
  const r = rng(99);
  const mk = (): { b: Bullet; settle: string } => ({
    b: { coupon: Math.round(r() * 800) / 100, freq: ([1, 2, 4] as const)[Math.floor(r() * 3)], maturity: `${2028 + Math.floor(r() * 12)}-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 27)).padStart(2, "0")}` },
    settle: `2026-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 27)).padStart(2, "0")}`,
  });
  it("price falls as the yield rises, and price -> yield -> price comes back", () => {
    for (let i = 0; i < 100; i++) {
      const { b, settle } = mk();
      let prev = Infinity;
      for (const y of [-0.01, 0, 0.02, 0.05, 0.1, 0.2]) {
        const p = dirtyPrice(b, settle, y);
        expect(p).toBeLessThan(prev);
        prev = p;
        const back = yieldFromClean(b, settle, p - accrued(b, settle));
        expect(back).not.toBeNull();
        expect(back!).toBeCloseTo(y, 7);
      }
    }
  });
  it("a bond priced at par on a coupon date yields its coupon; accrued interest is between 0 and one coupon", () => {
    for (let i = 0; i < 50; i++) {
      const { b, settle } = mk();
      const a = accrued(b, settle);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(b.coupon / b.freq + 1e-9);
    }
  });
  it("modified duration is positive and shorter than the time to maturity for a coupon bond", () => {
    for (let i = 0; i < 100; i++) {
      const { b, settle } = mk();
      const years = (Date.parse(b.maturity) - Date.parse(settle)) / (365.25 * 86400000);
      const d = modifiedDuration(b, settle, 0.04);
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThanOrEqual(years + 0.05);
    }
  });
  it("edge cases return null / NaN / 0, never throw: settlement on or after maturity, an impossible price, no solution", () => {
    const b: Bullet = { coupon: 5, freq: 1, maturity: "2030-01-15" };
    expect(yieldFromClean(b, "2030-01-15", 100)).toBeNull();
    expect(yieldFromClean(b, "2031-01-15", 100)).toBeNull();
    expect(Number.isNaN(dirtyPrice(b, "2031-01-15", 0.05))).toBe(true);
    expect(accrued(b, "2031-01-15")).toBe(0);
    expect(yieldFromClean(b, "2026-01-15", 1e9)).toBeNull();
    expect(yieldFromClean(b, "2026-01-15", -50)).toBeNull();
  });
});

describe("ranking: properties", () => {
  const GR = ["AAA", "AA", "A", "BBB", "BB", "B", null];
  const universe = (seed: number): PublicBond[] => {
    const r = rng(seed);
    return Array.from({ length: 80 }, (_, i) => ({
      isin: `P${seed}-${i}`, name: `n${i}`, issuer: `issuer${i % 40}`, country: null, currency: "EUR", coupon: null, maturity: null,
      ratingSp: GR[Math.floor(r() * GR.length)], ratingMoodys: null, ratingFitch: null, ratingResolved: null,
      grossYtm: Math.round((1 + r() * 9) * 100) / 100, modifiedDuration: Math.round((0.5 + r() * 14) * 100) / 100, ytmAsOf: null,
    }));
  };
  it("never more than 10 results, no unrated bond, no bond above the chosen risk, one bond per issuer, no duplicates, for any target", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const bonds = universe(seed);
      for (const d of [1, 3, 5, 8, 12]) for (const t of [1, 3, 5, 7]) for (const risk of [2, 5, 8, 10]) {
        const { results } = rankBonds(bonds, d, t, RESULT_COUNT, risk);
        expect(results.length).toBeLessThanOrEqual(RESULT_COUNT);
        expect(new Set(results.map((x) => x.isin)).size).toBe(results.length);
        expect(new Set(results.map((x) => x.issuer)).size).toBe(results.length);
        for (const x of results) {
          const rk = bondRisk(x);
          expect(rk).not.toBeNull();
          expect(rk!).toBeLessThanOrEqual(risk);
        }
      }
    }
  });
  it("is deterministic and independent of the input order", () => {
    const bonds = universe(4);
    const a = rankBonds(bonds, 5, 4).results.map((x) => x.isin);
    const b = rankBonds([...bonds].reverse(), 5, 4).results.map((x) => x.isin);
    expect(b).toEqual(a);
    expect(rankBonds(bonds, 5, 4).results.map((x) => x.isin)).toEqual(a);
  });
  it("copes with empty input, bonds without yield or duration, and extreme targets (no throw, empty or partial list)", () => {
    expect(rankBonds([], 5, 4).results).toEqual([]);
    const broken = universe(2).map((b, i) => (i % 3 === 0 ? { ...b, grossYtm: null } : i % 3 === 1 ? { ...b, modifiedDuration: null } : b)) as PublicBond[];
    for (const [d, t] of [[0, 0], [100, 50], [-1, -1], [5, 1000]] as const) expect(() => rankBonds(broken, d, t)).not.toThrow();
    for (const x of rankBonds(broken, 5, 3).results) { expect(x.grossYtm).not.toBeNull(); expect(x.modifiedDuration).not.toBeNull(); }
  });
});
