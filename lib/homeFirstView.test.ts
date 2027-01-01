import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

describe("home first view (10B-W0101-13)", () => {
  it("renders years in UTC, so server and browser agree around New Year (React #418)", () => {
    for (const f of ["components/FooterNote.tsx", "components/seo/CurveSection.tsx", "components/seo/YieldCurveChart.tsx"]) {
      expect(read(f)).not.toContain(".getFullYear()");
      expect(read(f)).toContain(".getUTCFullYear()");
    }
  });
  it("says why a locked Bond or Min. order cell has no value", () => {
    const s = read("components/Finder.tsx");
    expect(s).toContain("<Locked label={signedIn ? t.withPlus : t.freeAccount} />");
    expect(s).toContain("fmtMin(r.minInvestment, currency) : <Locked label={t.freeAccount} />");
  });
  it("adds no cookie-bar scroll to the desktop finder", () => {
    expect(read("app/globals.css")).toContain("html body:has(.finder-wide) { padding-bottom: 0 !important; }");
  });
});
