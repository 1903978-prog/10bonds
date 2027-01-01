import { describe, expect, it } from "vitest";

// Public addresses that answered 404 on production (crawl of 01 Jan 2027, docs/evidence/2027-01-01/w01-links.md).
const FIXES: [string, string][] = [
  ["/finder", "/"], ["/bond-finder", "/"], ["/search", "/"], ["/bonds", "/"], ["/en", "/"],
  ["/it/finder", "/it"], ["/fr/finder", "/fr"], ["/de/finder", "/de"],
  ["/signin", "/login"], ["/sign-in", "/login"], ["/register", "/signup"], ["/sign-up", "/signup"],
  ["/guides", "/knowledge"], ["/learn", "/knowledge"], ["/en/guides", "/knowledge"],
  ["/it/guides", "/it/guide"], ["/de/guides", "/de/ratgeber"],
  ["/it/pricing", "/pricing"], ["/fr/pricing", "/pricing"], ["/de/pricing", "/pricing"],
  ["/calculator", "/knowledge/bond-yield-calculator"],
  ["/imprint", "/legal-notice"], ["/legal", "/legal-notice"], ["/contact", "/legal-notice"],
];

type Redirect = { source: string; destination: string; permanent: boolean };

describe("public redirects", () => {
  it("sends each address that was a 404 permanently to a real page, in one hop", async () => {
    // @ts-expect-error plain .mjs config without types
    const cfg = (await import("../next.config.mjs")).default as { redirects: () => Promise<Redirect[]> };
    const list = await cfg.redirects();
    for (const [source, destination] of FIXES) {
      expect(list, source).toContainEqual({ source, destination, permanent: true });
      expect(list.some((r) => r.source === destination), destination).toBe(false);
    }
    expect(new Set(list.map((r) => r.source)).size).toBe(list.length);
  });
});
