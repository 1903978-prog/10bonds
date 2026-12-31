import { describe, expect, it } from "vitest";
import { bondProductLd } from "./jsonLd";

describe("bond structured data", () => {
  const ld = bondProductLd({ isin: "DE000LB39CB2", coupon: 3.802, maturity: "2031-02-27", currency: "EUR", ...({ ratingSp: "A", high52w: 99, grossYtm: 3.1, lrScore: 80 } as object) },
    { name: "LBBW 3.802% 2031", description: "d", url: "https://10bonds.com/bonds/DE000LB39CB2", issuer: "LBBW", text: { bond: "bond", maturity: "Maturity", currency: "Currency", inLanguage: "en" }, dataDate: "2026-12-28T00:00:00Z" });
  it("identifies the bond by ISIN and states only the terms", () => {
    expect(ld["@type"]).toBe("FinancialProduct");
    expect(ld.identifier.value).toBe("DE000LB39CB2");
    expect(ld.interestRate?.value).toBe(3.802);
    expect(ld.dateModified).toBe("2026-12-28");
  });
  it("never publishes ratings, prices, yields, ranges or the 10BONDS score", () => {
    const s = JSON.stringify(ld);
    for (const bad of ["ratingSp", "rating", "high52", "low52", "grossYtm", "lrScore", "yield", "price", "\"A\"", "99"]) expect(s).not.toContain(bad);
  });
  it("leaves out empty facts instead of inventing them", () => {
    const e = bondProductLd({ isin: "X", coupon: null, maturity: null, currency: "EUR" }, { name: "n", description: "d", url: "u", issuer: "i", text: { bond: "b", maturity: "m", currency: "c", inLanguage: "en" } });
    expect(e).not.toHaveProperty("interestRate");
    expect(e).not.toHaveProperty("additionalProperty");
    expect(e).not.toHaveProperty("dateModified");
  });
});
