import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guards for three faults found on the live site (audit 01 Jan 2027, docs/seo-audit-01-jan-2027.md).
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("SEO guards", () => {
  it("the root layout does not fix one Twitter title or description for every page", () => {
    const tw = /twitter:\s*\{([^}]*)\}/.exec(read("app/layout.tsx"))?.[1] ?? "";
    expect(tw).toContain("card");
    expect(tw).not.toMatch(/\btitle\s*:/);
    expect(tw).not.toMatch(/\bdescription\s*:/);
  });
  it("llms.txt is built per request so its links use the live SITE_URL", () => {
    expect(read("app/llms.txt/route.ts")).toMatch(/export const dynamic = "force-dynamic"/);
  });
  it("the English bond page breadcrumb does not list Home twice", () => {
    const line = /const bondsHub = .*/.exec(read("components/seo/BondIsinPage.tsx"))?.[0] ?? "";
    expect(line).toContain("enBondsPath()");
    expect(line).not.toMatch(/"\/"/);
  });
});
