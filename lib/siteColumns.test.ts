import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { SITE_COLUMNS, siteColumnsOf } from "./bonds";
import { REQUIRED_COLUMNS } from "./dataHealth";

// 13 Dec 2026: the bond copy is read with SITE_COLUMNS only. This fails when the code that turns a row into a bond starts reading a column
// that is not on the list (the site would silently see it as empty). A tripwire, not a proof: it reads `r.<field>` inside the three functions only
// (not r["x"], destructuring, or helpers handed `r`); a raw-row read added elsewhere in reload() needs its column added to SITE_COLUMNS by hand.
const fieldsIn = (file: string, from: RegExp, to: RegExp) => {
  const src = readFileSync(new URL(file, import.meta.url), "utf8"); const a = src.search(from); const b = src.slice(a).search(to);
  return [...src.slice(a, a + b).matchAll(/\br\.([a-z_0-9]+)/g)].map((m) => m[1]!);
};
describe("bond copy columns", () => {
  it("every column rowToBond, classifyRow and priceMetaOf read is on SITE_COLUMNS, and so is every required column", () => {
    const used = new Set([
      ...fieldsIn("./bonds.ts", /function rowToBond\(/, /\n}\n/),
      ...fieldsIn("./bonds.ts", /export function priceMetaOf\(/, /\n}\n/),
      ...fieldsIn("./classify.ts", /export function classifyRow\(/, /\n}\n/),
    ]);
    expect(used.size).toBeGreaterThan(20);
    for (const c of [...used, ...REQUIRED_COLUMNS]) expect(SITE_COLUMNS, c).toContain(c);
  });
  it("reads only the listed columns the copy has, in list order", () => {
    expect(siteColumnsOf(["risk_news", "isin", "name", "dormant", "assessment_credit_note"])).toEqual(["isin", "name", "dormant"]);
  });
});
