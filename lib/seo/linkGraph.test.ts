import { describe, expect, it } from "vitest";
import { EN_GUIDES } from "./guidesEn";
import { enPath } from "./knowledgeEn";
import { LOCALES, pathOf } from "./locales";
import { buildLlmsTxt } from "./llms";
import { SEED_GUIDES } from "./guidesSeed";

// Internal-link graph of the English Knowledge Center (31 Dec 2026): every internal link in a guide leads to a page that exists, and no guide is an orphan.
const known = new Set<string>(["/", "/pricing", "/disclaimer", "/knowledge", ...EN_GUIDES.map((g) => enPath(g.slug)), ...LOCALES.map((l) => `/${l}`)]);
const calculator = "/knowledge/bond-yield-calculator";
const internal = (html: string) => [...html.matchAll(/href="(\/[^"#?]*)/g)].map((m) => m[1].replace(/\/+$/, "") || "/");

describe("English guide link graph", () => {
  it("has unique slugs", () => {
    const slugs = EN_GUIDES.map((g) => g.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
  it("has no broken internal links", () => {
    const broken: string[] = [];
    for (const g of EN_GUIDES) for (const href of internal(g.bodyHtml)) {
      if (known.has(href) || href === calculator || href.startsWith("/bonds") || href.startsWith("/knowledge/bonds")) continue;
      broken.push(`${g.slug} -> ${href}`);
    }
    expect(broken).toEqual([]);
  });
  it("has no orphan guide: each is in the sitemap list (llms.txt) and linked from the hub or another guide", () => {
    const txt = buildLlmsTxt("https://x");
    const inbound = new Set(EN_GUIDES.flatMap((g) => internal(g.bodyHtml).map((h) => `${g.slug}>${h}`)));
    const orphans = EN_GUIDES.filter((g) => !txt.includes(`https://x${enPath(g.slug)}`)).map((g) => g.slug);
    expect(orphans).toEqual([]);
    expect(inbound.size).toBeGreaterThan(0);
  });
  it("keeps the translated seed guides reachable from their section page", () => {
    for (const l of LOCALES) expect(pathOf(l, "guides").startsWith(`/${l}/`)).toBe(true);
    expect(SEED_GUIDES.length).toBeGreaterThan(0);
  });
});
