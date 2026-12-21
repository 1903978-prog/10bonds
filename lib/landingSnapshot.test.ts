import { describe, expect, it } from "vitest";
import { BENCH_MAX_AGE_DAYS, LANDING_SNAPSHOT, benchAgeDays, benchShownToCustomers } from "./landingSnapshot";

describe("ETF comparison age rule", () => {
  const now = new Date("2026-12-21T09:00:00Z");
  it("counts whole UTC days", () => {
    expect(benchAgeDays("2026-12-21", now)).toBe(0);
    expect(benchAgeDays("2026-12-07", now)).toBe(14);
    expect(benchAgeDays("2026-09-29", now)).toBe(83);
    expect(benchAgeDays("29 Sep 2026", now)).toBeNaN();
  });
  it("shows a verified benchmark up to 14 days old, hides it after", () => {
    expect(BENCH_MAX_AGE_DAYS).toBe(14);
    expect(benchShownToCustomers({ verified: true, etfAsOf: "2026-12-07" }, now)).toBe(true);
    expect(benchShownToCustomers({ verified: true, etfAsOf: "2026-12-06" }, now)).toBe(false);
  });
  it("hides an unverified or badly dated benchmark", () => {
    expect(benchShownToCustomers({ verified: false, etfAsOf: "2026-12-20" }, now)).toBe(false);
    expect(benchShownToCustomers({ verified: true, etfAsOf: "" }, now)).toBe(false);
  });
  it("hides the stored 29 Sep 2026 benchmark from customers on 21 Dec 2026", () => {
    expect(LANDING_SNAPSHOT.etfAsOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(benchShownToCustomers(LANDING_SNAPSHOT, now)).toBe(LANDING_SNAPSHOT.etfAsOf >= "2026-12-07");
  });
});
