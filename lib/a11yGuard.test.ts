// Accessibility guard (W20, 01 Jan 2027): source checks for the fixes made after the axe run, so they cannot silently disappear.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("accessibility fixes stay in place", () => {
  it("layout has a skip link that targets the main landmark", () => {
    const l = read("app/layout.tsx");
    expect(l).toContain('href="#main"');
    expect(l).toMatch(/<main id="main"/);
  });
  it("stylesheet honours reduced motion", () => {
    expect(read("app/globals.css")).toMatch(/prefers-reduced-motion: reduce\) \{[^}]*transition-duration/);
  });
  it("admin inputs and dots carry accessible names", () => {
    expect(read("components/RiskBandsAdmin.tsx").match(/aria-label=\{`Position/g)?.length).toBe(2);
    expect(read("components/LegalRiskAdmin.tsx")).toContain('role="img" aria-label={c.level}');
    expect(read("components/brokers/BrokerAdmin.tsx")).toContain("aria-label={`Show ${name(id)} in the list`}");
    expect(read("components/brokers/BrokerAdmin.tsx").match(/<textarea aria-label=/g)?.length).toBe(3);
    expect(read("components/BondImportPanel.tsx")).toContain('aria-label="Bond file to import');
    expect(read("components/seo/admin/Overview.tsx")).toContain("aria-label={`Status:");
  });
  it("Finder pop-ups close with Escape", () => {
    expect(read("components/Finder.tsx").match(/useEscape\(onClose\)/g)?.length).toBe(3);
  });
  it("scrollable tables can be reached by keyboard", () => {
    expect(read("components/FunnelAdmin.tsx")).toContain('tabIndex={0} role="region"');
  });
  it("article links are underlined (not colour only) and dark CTA text is readable", () => {
    expect(read("components/seo/Seo.tsx")).toContain("[&_a]:underline");
    expect(read("app/globals.css")).toContain("html.dark a.cta");
  });
});
