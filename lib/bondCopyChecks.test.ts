import { describe, expect, it } from "vitest";
import { checkRow, priceDateOf, summarise, type CopyRow } from "./bondCopyChecks";

const NOW = Date.parse("2026-12-31T09:00:00Z");
// US0378331005 is a valid ISIN (check digit 5).
const ok: CopyRow = { isin: "US0378331005", currency: "USD", gross_ytm: 4.2, modified_duration: 5, clean_price: 98, price_as_of: "2026-12-30T10:00:00Z", ytm_as_of: "2026-12-30T10:00:00Z", price_source: "onvista", maturity: "2030-01-01" };

describe("bond copy row checks", () => {
  it("accepts a good row", () => expect(checkRow(ok, NOW)).toEqual([]));
  it("flags a bad ISIN format and a bad check digit", () => {
    expect(checkRow({ ...ok, isin: "us0378331005" }, NOW)).toContain("isin_format");
    expect(checkRow({ ...ok, isin: "US0378331006" }, NOW)).toContain("isin_check_digit");
  });
  it("flags null, zero, negative and silly yields and prices", () => {
    expect(checkRow({ ...ok, gross_ytm: null }, NOW)).toContain("yield_missing");
    expect(checkRow({ ...ok, gross_ytm: 0 }, NOW)).toContain("yield_not_positive");
    expect(checkRow({ ...ok, gross_ytm: 30 }, NOW)).toContain("yield_implausible");
    expect(checkRow({ ...ok, clean_price: 0 }, NOW)).toContain("price_not_positive");
    expect(checkRow({ ...ok, clean_price: 204.72 }, NOW)).toContain("price_implausible");
  });
  it("reports a price with no date and never fills one in", () => {
    const r = { ...ok, price_as_of: null };
    expect(checkRow(r, NOW)).toContain("price_without_date");
    expect(priceDateOf(r)).toBeNull(); // the yield date is not copied into the price date
    expect(priceDateOf(ok)).toBe("2026-12-30T10:00:00Z");
    expect(priceDateOf({ clean_price: null, price_as_of: "2026-12-30T10:00:00Z" })).toBeNull();
  });
  it("flags future dates, a price without source and matured bonds", () => {
    expect(checkRow({ ...ok, price_as_of: "2027-01-05T00:00:00Z" }, NOW)).toContain("price_date_in_future");
    expect(checkRow({ ...ok, ytm_as_of: "2027-01-05T00:00:00Z" }, NOW)).toContain("yield_date_in_future");
    expect(checkRow({ ...ok, price_source: null }, NOW)).toContain("price_without_source");
    expect(checkRow({ ...ok, maturity: "2026-12-01" }, NOW)).toContain("matured");
  });
  it("counts duplicates and problems", () => {
    const s = summarise([ok, ok, { ...ok, isin: "US0378331006" }], NOW);
    expect(s.duplicateIsins).toBe(1);
    expect(s.perIssue.isin_check_digit).toBe(1);
  });
});
