import { describe, expect, it } from "vitest";
import { FINDER_TEXT } from "./finderText";
import { urlLang } from "./urlLang";
import { absurdSearchParam } from "./searchParamGuard";
import { SITE_URL } from "./seo/crawl";
import { buildLlmsTxt } from "./seo/llms";
import { EN_GUIDES } from "./seo/guidesEn";
import { STALE_DAYS } from "./staleRule";

describe("W28 browser-acceptance fixes", () => {
  it("stale notice carries the date of the newest yield and the age, in every language", () => {
    for (const l of ["en", "it", "fr", "de"] as const) {
      const t = FINDER_TEXT[l].stale(10, "22 Dec 2026");
      expect(t).toContain("22 Dec 2026");
      expect(t).toContain("10");
    }
  });

  it("the date line does not promise 'every Monday' as a fact and names the stale limit", () => {
    for (const l of ["en", "it", "fr", "de"] as const) {
      expect(FINDER_TEXT[l].asOf).not.toMatch(/Monday|lunedì|lundi|Montag/);
      expect(FINDER_TEXT[l].weekly(STALE_DAYS)).toContain(String(STALE_DAYS));
    }
  });

  it("the canonical site address defaults to 10bonds.com and llms.txt never points at fly.dev", () => {
    expect(SITE_URL).toBe("https://10bonds.com");
    const txt = buildLlmsTxt();
    expect(txt).toContain("https://10bonds.com/");
    expect(txt).not.toContain("fly.dev");
  });

  it("cookie banner language follows the URL prefix", () => {
    expect(urlLang("/it")).toBe("it");
    expect(urlLang("/fr/courtiers-obligations")).toBe("fr");
    expect(urlLang("/de/ratgeber/x")).toBe("de");
    expect(urlLang("/pricing")).toBeNull();
    expect(urlLang("/italy")).toBeNull();
    expect(urlLang(null)).toBeNull();
  });

  it("absurd search numbers are refused, normal and slightly off ones are not", () => {
    const q = (s: string) => new URLSearchParams(s);
    expect(absurdSearchParam(q("duration=1e9"))).toBe("duration");
    expect(absurdSearchParam(q("ytm=9999"))).toBe("ytm");
    expect(absurdSearchParam(q("risk=-3"))).toBe("risk");
    expect(absurdSearchParam(q("duration=30&ytm=5.5&risk=10"))).toBeNull();
    expect(absurdSearchParam(q("duration=abc"))).toBeNull();
    expect(absurdSearchParam(q(""))).toBeNull();
  });

  it("English guides use 03 Nov 2026 style dates", () => {
    const long = /\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d\b/;
    for (const g of EN_GUIDES) expect(g.bodyHtml, g.slug).not.toMatch(long);
  });
});
