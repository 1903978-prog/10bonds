import { describe, expect, it } from "vitest";
import { checkDates, checkDuplicates, checkImplausible, checkOrphans, checkSpread, checkYieldVsPrice, consistencyScore, recomputedYield, type QRow } from "./dataQuality";
import { dirtyPrice, accrued, yieldFromClean } from "./yieldCalc";

const NOW = Date.parse("2027-01-01T00:00:00Z");
const base: QRow = { isin: "XS0000000001", issuer: "Acme SA", currency: "EUR", coupon: 4, maturity: "2031-06-15", gross_ytm: null, modified_duration: 4, spread_bund_bp: null, ytm_as_of: "2026-12-30T00:00:00Z", price_as_of: "2026-12-30T00:00:00Z", clean_price: null, coupon_frequency: 1 };
// A clean price that is exactly 5.000 % annual on 30 Dec 2026.
const b = { coupon: 4, freq: 1 as const, maturity: "2031-06-15" };
const price5 = dirtyPrice(b, "2026-12-30", 0.05) - accrued(b, "2026-12-30");
const row = (o: Partial<QRow>): QRow => ({ ...base, clean_price: price5, gross_ytm: 5, ...o });

describe("yield against price", () => {
  it("recomputes the yield the price was built from", () => {
    const c = recomputedYield(row({}));
    expect("y" in c && c.y).toBeCloseTo(5, 3);
  });
  it("passes a matching row and flags a 40 bp gap, worst first", () => {
    const r = checkYieldVsPrice([row({}), row({ isin: "XS0000000002", gross_ytm: 5.4 }), row({ isin: "XS0000000003", gross_ytm: 5.2 })]);
    expect(r.checked).toBe(3);
    expect(r.flagged).toBe(2);
    expect(r.worst[0].isin).toBe("XS0000000002");
  });
  it("counts what it cannot check and never guesses", () => {
    const r = checkYieldVsPrice([row({ clean_price: null }), row({ coupon: null }), row({ gross_ytm: null }), row({ price_as_of: null, ytm_as_of: null })]);
    expect(r.checked).toBe(0);
    expect(r.skipped).toEqual({ no_price: 1, no_coupon_or_maturity: 1, no_stored_yield: 1, no_date: 1 });
  });
  it("leaves inflation-linked bonds out, because price alone cannot reproduce their real yield", () => {
    const r = checkYieldVsPrice([row({ gross_ytm: 9, inflation_linked: true })]);
    expect(r.checked).toBe(0);
    expect(r.skipped).toEqual({ inflation_linked: 1 });
  });
  it("splits the result by which date the price was settled on", () => {
    const r = checkYieldVsPrice([row({}), row({ isin: "XS0000000002", price_as_of: null, gross_ytm: 6 })]);
    expect(r.byDateBasis).toEqual({ price_date: { checked: 1, flagged: 0 }, yield_date: { checked: 1, flagged: 1 } });
  });
  it("notes a gap that a semi-annual convention explains", () => {
    // stored yield = what a semi-annual reading of the price gives; the annual default then disagrees.
    const semiYield = yieldFromClean({ ...b, freq: 2 }, "2026-12-30", price5)! * 100;
    const r = checkYieldVsPrice([row({ coupon_frequency: null, gross_ytm: semiYield })], 0.01);
    expect(semiYield).not.toBeCloseTo(5, 4);
    expect(r.flagged).toBe(1);
    expect(r.explainedBySemiAnnual).toBe(1);
  });
});

describe("spread against the app's spread", () => {
  const curve = [{ years: 2, ytm: 2 }, { years: 6, ytm: 3 }];
  it("flags a stored spread far from the app's", () => {
    const r = checkSpread([row({ spread_bund_bp: 200 }), row({ isin: "XS0000000002", spread_bund_bp: 350 }), row({ isin: "XS0000000003" }), row({ isin: "XS0000000004", spread_bund_bp: 10, modified_duration: 9 })], curve);
    // duration 4 -> Bund 2.5 %, app spread 250 bp
    expect(r.checked).toBe(2);
    expect(r.flagged).toBe(2);
    expect(r.skipped).toEqual({ no_stored_spread: 1, no_app_spread: 1 });
  });
});

describe("dates", () => {
  it("flags an old yield date whose yield already matches the newest price", () => {
    const r = checkDates([row({ ytm_as_of: "2026-12-10T00:00:00Z" }), row({ isin: "XS0000000002", ytm_as_of: "2026-12-10T00:00:00Z", gross_ytm: 7 }), row({ isin: "XS0000000003", ytm_as_of: null })]);
    expect(r.yieldDateOlderThanPrice).toBe(2);
    expect(r.flagged).toBe(1);
    expect(r.worst[0].isin).toBe("XS0000000001");
    expect(r.yieldDateMissing).toBe(1);
  });
});

describe("orphans and duplicates", () => {
  it("counts child rows whose ISIN has no bond code", () => {
    const r = checkOrphans({ ytm_history: [{ isin: "A" }, { isin: "B", n: 3 }, { isin: "B", n: 2 }, { isin: "C" }] }, new Set(["A"]));
    expect(r.ytm_history).toEqual({ rows: 7, orphanRows: 6, orphanIsins: 2, examples: ["B (5 rows)", "C (1 rows)"] });
  });
  it("finds duplicate ISINs, same terms under two ISINs and issuer spellings", () => {
    const d = checkDuplicates([row({}), row({}), row({ isin: "XS0000000009", issuer: "ACME S.A." }), row({ isin: "XS0000000010", issuer: "Acme Group", coupon: 3 }), row({ isin: "XS0000000011", issuer: "Other", coupon: 1 })]);
    expect(d.duplicateIsins).toBe(1);
    expect(d.sameTermsUnderTwoIsins).toBe(1);
    expect(d.spellingVariantGroups).toBe(1);
  });
});

describe("implausible values", () => {
  it("counts each rule", () => {
    const r = checkImplausible([
      row({ isin: "A", gross_ytm: -0.5 }), row({ isin: "B", gross_ytm: 40 }), row({ isin: "C", gross_ytm: null }), row({ isin: "D", maturity: "2026-01-01" }),
      row({ isin: "E", coupon: 35 }), row({ isin: "F", modified_duration: 9 }), row({ isin: "G", modified_duration: null }), row({ isin: "H" }),
    ], NOW);
    expect(r.perRule).toEqual({ yield_missing: 1, yield_negative: 1, yield_above_25: 1, matured_still_listed: 1, coupon_out_of_range: 1, duration_above_maturity: 1, duration_missing_or_not_positive: 1 });
    expect(r.flagged).toBe(7);
  });
});

describe("score", () => {
  it("is 10 when clean, falls with the rates, and is capped at 7 when something is unmeasured", () => {
    const z = { yieldRate: 0, spreadRate: 0, dateRate: 0, orphanRate: 0, duplicateRate: 0, implausibleRate: 0 };
    expect(consistencyScore(z)).toEqual({ score: 10, capped: false });
    expect(consistencyScore({ ...z, yieldRate: 0.5 }).score).toBe(8.8);
    expect(consistencyScore({ ...z, spreadRate: null })).toEqual({ score: 7, capped: true });
  });
});
