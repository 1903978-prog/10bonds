import { describe, expect, it } from "vitest";
import { bondProductLd, bondWebPageLd } from "./jsonLd";

const keys = (v: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keys(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); keys(x, out); }
  return out;
};

describe("bond structured data", () => {
  const facts = { isin: "DE000LB39CB2", coupon: 3.802, maturity: "2031-02-27", currency: "EUR", ...({ ratingSp: "A", high52w: 99, low52w: 90, grossYtm: 3.1, lrScore: 80, cleanPrice: 98.7 } as object) };
  const ld = bondProductLd(facts, { name: "LBBW 3.802% 2031", description: "d", url: "https://10bonds.com/bonds/DE000LB39CB2", issuer: "LBBW", text: { bond: "bond", maturity: "Maturity", currency: "Currency" } });
  it("identifies the bond by ISIN and states only the terms", () => {
    expect(ld["@type"]).toBe("FinancialProduct");
    expect(ld.identifier.value).toBe("DE000LB39CB2");
    expect(ld.interestRate?.value).toBe(3.802);
  });
  it("uses only fields that exist on a schema.org FinancialProduct", () => {
    expect([...keys(ld)].sort()).toEqual(["@context", "@type", "additionalProperty", "alternateName", "category", "description", "identifier", "interestRate", "name", "propertyID", "provider", "unitText", "url", "value"].sort());
  });
  it("never publishes ratings, prices, yields, ranges or the 10BONDS score", () => {
    const k = keys(ld);
    for (const bad of ["ratingSp", "rating", "ratingValue", "high52w", "low52w", "grossYtm", "lrScore", "cleanPrice", "price", "yield"]) expect(k.has(bad)).toBe(false);
    const values = JSON.stringify(ld);
    for (const leaked of ["\"ratingSp\"", ":99", ":90", ":3.1,", ":80", "98.7"]) expect(values).not.toContain(leaked);
  });
  it("leaves out empty facts instead of inventing them", () => {
    const e = bondProductLd({ isin: "X", coupon: null, maturity: null, currency: "EUR" }, { name: "n", description: "d", url: "u", issuer: "i", text: { bond: "b", maturity: "m", currency: "c" } });
    expect(e).not.toHaveProperty("interestRate");
    expect(e).not.toHaveProperty("additionalProperty");
  });
});

describe("bond page structured data", () => {
  it("carries the language, the site and the data date on a WebPage", () => {
    const w = bondWebPageLd({ name: "n", url: "u", inLanguage: "it", dataDate: "2026-12-28T00:00:00Z" });
    expect(w["@type"]).toBe("WebPage");
    expect(w.dateModified).toBe("2026-12-28");
    expect(w.inLanguage).toBe("it");
    expect(bondWebPageLd({ name: "n", url: "u", inLanguage: "it" })).not.toHaveProperty("dateModified");
  });
});
