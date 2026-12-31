import { describe, expect, it } from "vitest";
import { issuerKey as neutral } from "./issuerKey";
import { issuerKey as ranking } from "./ranking";
import { issuerClass, sovereignOf, countryCode } from "./issuerClassify";
import * as viaSeo from "./seo/classify";

// lib/issuerKey.ts is a copy of the one in lib/ranking.ts (kept apart to avoid an import circle). They must give the same key for any name.
const NAMES = ["Axa SA", "AXA S.A.", "Deutsche Bank AG", "Société Générale", "Intesa Sanpaolo S.p.A.", "ENEL Finance International N.V.", "Republic of Italy", "Bundesrepublik Deutschland",
  "Nordea Bank Abp", "Volkswagen Intl Finance NV", "Telefónica Emisiones, S.A.U.", "BNP Paribas SA 2.5% 2031", "KfW", "  spaced   out  ", "", null, undefined, "A.B. Foo ltd.", "Åland Ab"];
describe("issuerKey copy", () => {
  it("equals the ranking's for every sample name, with and without a name", () => {
    for (const n of NAMES) for (const isin of ["XS0000000001", "FR0000000002"]) {
      const b = { issuer: n as string | null, isin };
      expect(neutral(b)).toBe(ranking(b));
    }
  });
  it("the classifier answers the same through the old seo path and the new one", () => {
    expect(viaSeo.issuerClass).toBe(issuerClass);
    expect(viaSeo.sovereignOf).toBe(sovereignOf);
    expect(viaSeo.countryCode).toBe(countryCode);
    expect(issuerClass({ issuer: "Republic of Italy", isin: "IT0000000001", country: "IT" })).toBe("sovereign");
    expect(issuerClass({ issuer: "KfW", isin: "DE0000000001", country: "DE" })).toBe("agency");
    expect(issuerClass({ issuer: "Air France-KLM", isin: "FR0000000001", country: "FR" })).toBe("corporate");
  });
});
