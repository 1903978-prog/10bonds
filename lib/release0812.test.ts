import { describe, expect, it } from "vitest";
import { LANDING_TEXT } from "./landingText";
import { PRICING_TEXT } from "./pricingText";
import { CALC_UI } from "./seo/calculatorExtras";
import { formatDate } from "./formatDate";

describe("08 Dec 2026 release texts", () => {
  it("landing: plain button and one plain sentence in every language", () => {
    expect(LANDING_TEXT.en.cta).toBe("Show 10 bonds for these settings");
    expect(LANDING_TEXT.it.cta).toBe("Mostra 10 obbligazioni per queste impostazioni");
    expect(LANDING_TEXT.fr.cta).toBe("Afficher 10 obligations pour ces paramètres");
    expect(LANDING_TEXT.de.cta).toBe("10 Anleihen für diese Einstellungen anzeigen");
    expect(LANDING_TEXT.en.plain).toBe("Pick how long you want to invest and the risk level you choose: we show the 10 euro bonds that pay the most for that risk.");
    for (const l of ["en", "it", "fr", "de"] as const) expect(LANDING_TEXT[l].plain.length).toBeGreaterThan(40);
  });
  it("pricing: coming-soon items are apart from the included lines", () => {
    for (const l of ["en", "it", "fr", "de"] as const) {
      const t = PRICING_TEXT[l];
      expect(t.comingSoonLabel.length).toBeGreaterThan(5);
      expect(t.plans.premium.soon).toHaveLength(2);
      expect(t.plans.pro.soon).toHaveLength(1);
      for (const k of ["free", "plus", "premium", "pro"] as const) {
        for (const line of t.plans[k].extra) expect(line).not.toMatch(/coming soon|in arrivo|bientôt|demnächst|pending regulatory|in attesa|en attente|vorbehaltlich/i);
      }
    }
    expect(PRICING_TEXT.en.comingSoonLabel).toBe("Coming soon (not included yet)");
  });
  it("calculator: one message per box in every language", () => {
    for (const l of ["en", "it", "fr", "de"] as const) for (const k of ["price", "coupon", "tax", "maturity"] as const) expect(CALC_UI[l].errors[k].length).toBeGreaterThan(10);
    expect(CALC_UI.en.errors.price).toBe("Price must be above 0 and at most 300.");
  });
  it("sample maturity shows as 15 Mar 2031", () => {
    expect(formatDate("2031-03-15")).toBe("15 Mar 2031");
  });
});
