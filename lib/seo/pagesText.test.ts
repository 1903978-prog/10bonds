import { describe, expect, it } from "vitest";
import { HOME } from "./pagesText";
import { PRICING_TEXT } from "../pricingText";
import { LOCALES } from "./locales";

// Audit 19 Dec 2026: the German home page promised "10 single-bond and 3 portfolio searches a week" while the code has one
// shared daily allowance (lib/searchQuota.ts, lib/searchLimits.ts). Every language says the same as the Plans page.
describe("language home pages: Free search allowance", () => {
  for (const l of LOCALES) {
    it(`${l}: the Free plan uses the daily allowance in force`, () => {
      const free = HOME[l].plans[0].text;
      expect(free).toContain("{n}");
      expect(free).not.toMatch(/semaine|Woche|settimana|week/i);
      expect(free.replace("{n}", "10")).toContain(PRICING_TEXT[l].limit(10));
    });
    it(`${l}: features not included yet are kept apart from the plan text`, () => {
      for (const p of HOME[l].plans) expect(p.text).not.toMatch(/In arrivo|Bientôt|Demnächst/);
    });
  }
});
