import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FOOTER_NOTE, footerCompany, footerLang } from "./footerNote";
import { LANDING_TEXT } from "./landingText";
import { COMPANY } from "./legal";

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

describe("footer note", () => {
  it("picks the page's language", () => {
    expect(footerLang("/")).toBe("en");
    expect(footerLang("/pricing")).toBe("en");
    expect(footerLang("/it")).toBe("it");
    expect(footerLang("/fr/obligations")).toBe("fr");
    expect(footerLang("/de/anleihen")).toBe("de");
    expect(footerLang("/italy")).toBe("en");
  });
  it("every language carries only the short disclaimer (plan terms are on Pricing)", () => {
    for (const [l, t] of Object.entries(FOOTER_NOTE)) {
      expect(t, l).not.toMatch(/Stripe/);
      expect(t, l).toMatch(/10BONDS/);
      expect(t.length, l).toBeLessThan(240); // fits one line on desktop
    }
    expect(FOOTER_NOTE.en.match(/not advice/g)).toHaveLength(1);
  });
});

import { FOOTER_LINKS } from "./footerNote";
describe("legal menu", () => {
  it("has every link in all four languages", () => {
    for (const l of ["en", "it", "fr", "de"] as const) {
      for (const k of ["disclaimer", "methodology", "rating", "ranking", "terms", "privacy", "cookies", "pro"] as const) expect(FOOTER_LINKS[l][k].length).toBeGreaterThan(2);
    }
  });
});

describe("footer operator details", () => {
  it("names the operator, registry code and registered office in all four languages", () => {
    for (const l of ["en", "it", "fr", "de"] as const) {
      const t = footerCompany(l);
      expect(t, l).toContain("Square One OÜ");
      expect(t, l).toContain("14035002");
      expect(t, l).toContain(COMPANY.address);
    }
    expect(footerCompany("it")).toContain("Codice di registro");
    expect(footerCompany("de")).toContain("Registercode");
  });
  it("the footer component shows them with the contact e-mail and the 'how we calculate' link", () => {
    const src = read("components/FooterNote.tsx");
    expect(src).toContain("footerCompany(lang)");
    expect(src).toContain("mailto:${COMPANY.privacyEmail}");
    expect(src).toContain('href="/how-we-calculate"');
  });
});

describe("brand wording", () => {
  // "Model-based" is the wording since the 13 Dec 2026 legal release; "AI-based" is caught by lib/legalRisk.
  it("headline, title and meta description never say 'AI-powered' or 'Mathematics-based', in any language", () => {
    const banned = /AI[- ]powered|Mathematics[- ]based|basat[oi] sulla matematica|fondée? sur les mathématiques|mathematikbasiert/i;
    for (const f of ["app/layout.tsx", "lib/landingText.ts", "lib/seo/pagesText.ts"]) expect(read(f), f).not.toMatch(banned);
    for (const t of Object.values(LANDING_TEXT)) expect(`${t.h1a} ${t.h1b}`).toMatch(/model|modell|modèle|modello/i);
  });
});
