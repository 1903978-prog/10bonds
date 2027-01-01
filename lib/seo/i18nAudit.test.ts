import { describe, expect, it } from "vitest";
import { absoluteLanguages, enGuideAlternates, guideWithEnglish } from "./alternatesFor";
import { bondAlternates } from "./bondPages";
import { bondMapAlternates, bondMapPath } from "./bondMap";
import { bundCurveAlternates, bundCurvePath } from "./bundCurve";
import { EN_GUIDES } from "./guidesEn";
import { META_FIXES } from "./guidesDepth";
import { SEED_GUIDES } from "./guidesSeed";
import { englishSentences, hreflangProblems, metaIssues, missingWordKeys, type Alt } from "./i18nAudit";
import { insightsAlternates, insightsPath } from "./insights";
import { CALCULATOR_EN, calcLangs, enPath, hubLangs, withEnglish } from "./knowledgeEn";
import { CALCULATORS } from "./calculators";
import { ldLanguage, LOCALE, LOCALES, pathOf } from "./locales";
import { brokerMetadata, brokerSitemapEntries, sectionMetadata } from "../brokers/seo";
import { brokerPath } from "../brokers/content";
import { SEED_TARIFFS } from "../brokers/data";
import { sectionAlternates } from "./site";
import type { Guide } from "./store";
import { curveAlternates, curvePath } from "./yieldCurves";

const seeds = SEED_GUIDES.map((g) => ({ ...g, ...(META_FIXES.find((f) => f.locale === g.locale && f.slug === g.slug) ?? {}) }));
const guides = seeds.map((g) => ({ locale: g.locale, slug: g.slug, translationGroup: g.group ?? g.topic, noindex: false, canonicalUrl: null }) as unknown as Guide);

describe("word lists", () => {
  it("IT, FR and DE have the same keys", () => expect(missingWordKeys()).toEqual([]));
});

describe("hreflang of the page families (page <link> tags)", () => {
  const graph: Record<string, Alt> = {};
  const add = (path: string, a: unknown) => (graph[path] = a as Alt);
  for (const l of LOCALES) {
    add(pathOf(l, "knowledge"), withEnglish(pathOf(l, "knowledge"), enPath(), hubLangs()));
    add(pathOf(l, "tools", CALCULATORS[l].slug), withEnglish(pathOf(l, "tools", CALCULATORS[l].slug), enPath(CALCULATOR_EN.slug), calcLangs()));
  }
  add(enPath(), withEnglish(enPath(), enPath(), hubLangs()));
  add(enPath(CALCULATOR_EN.slug), withEnglish(enPath(CALCULATOR_EN.slug), enPath(CALCULATOR_EN.slug), calcLangs()));
  for (const l of [...LOCALES, "en" as const]) {
    add(curvePath(l), curveAlternates(l));
    add(insightsPath(l), insightsAlternates(l));
    add(bondMapPath(l), bondMapAlternates(l));
    add(bundCurvePath(l), bundCurveAlternates(l));
  }
  for (const l of LOCALES) for (const s of ["guides", "bonds", "tools", "method", "team"] as const) add(pathOf(l, s), sectionAlternates(l, s));
  // Section hubs have no English twin, so they carry the three languages and each lists itself and the others.
  it("are reciprocal, self-referencing and carry an x-default where English exists", () => {
    const problems = hreflangProblems(graph).filter((p) => !/no x-default/.test(p) || Object.keys(graph).some((k) => p.startsWith(k + ":") && (graph[k]?.languages ?? {}).en));
    expect(problems).toEqual([]);
  });
  it("bond pages list every language and x-default", () => {
    const a = bondAlternates("it", "IT0000000001") as Alt;
    expect(Object.keys(a.languages!).sort()).toEqual(["de-DE", "en", "fr-FR", "it-IT", "x-default"]);
  });
  it("guides (with or without an English version) are reciprocal across all seeds", () => {
    const g2: Record<string, Alt> = {};
    for (const g of guides) g2[pathOf(g.locale, "guides", g.slug)] = guideWithEnglish(g, guides) as Alt;
    for (const e of EN_GUIDES) g2[enPath(e.slug)] = enGuideAlternates(e.slug, e.group, guides) as Alt;
    expect(hreflangProblems(g2).filter((p) => !/no x-default/.test(p))).toEqual([]);
    // Every guide that has an English twin points to it, with x-default.
    for (const g of guides) {
      const en = EN_GUIDES.find((e) => e.group === g.translationGroup);
      const langs = (guideWithEnglish(g, guides) as Alt).languages ?? {};
      if (en) expect(langs["x-default"]).toBe(enPath(en.slug));
    }
  });
});

describe("sitemap uses the same hreflang set as the page", () => {
  it("absolute version of the page's languages", () => {
    const g = guides.find((x) => x.translationGroup === "ytm" && x.locale === "it")!;
    const alt = guideWithEnglish(g, guides);
    const abs = absoluteLanguages(alt, "https://x.test");
    expect(Object.keys(abs)).toEqual(Object.keys((alt as Alt).languages!));
    expect(Object.values(abs).every((v) => v.startsWith("https://x.test/"))).toBe(true);
    expect(abs["x-default"]).toBe("https://x.test/knowledge/yield-to-maturity");
  });
});

describe("content", () => {
  it("meta titles and descriptions: right length, no duplicates inside a language", () => {
    const m = metaIssues(seeds);
    expect(m.long).toEqual([]);
    expect(m.dLong).toEqual([]);
    expect(m.dupTitles).toEqual([]);
    expect(m.dupDescriptions).toEqual([]);
  });
  it("no English sentences inside Italian, French or German guides", () => {
    const found = seeds.flatMap((g) => englishSentences(g.bodyHtml, g.locale).map((s) => `${g.locale}/${g.slug}: ${s}`));
    expect(found).toEqual([]);
  });
  it("JSON-LD language tag matches the lang attribute", () => {
    expect(ldLanguage("en")).toBe("en");
    for (const l of LOCALES) expect(ldLanguage(l)).toBe(LOCALE[l].hreflang);
  });
});

describe("broker pages: sitemap and page list the same languages", () => {
  const ids = (c: "it" | "fr" | "de") => SEED_TARIFFS.filter((t) => t.country === c && t.data.eligible).map((t) => t.brokerId);
  const entries = brokerSitemapEntries({ it: true, fr: true, de: true });
  const site = (p: string) => entries.find((e) => e.url.endsWith(p))!;
  it("section: x-default like the page", () => {
    const page = (sectionMetadata("it", true).alternates?.languages ?? {}) as Record<string, string>;
    expect(Object.keys(site("/it/broker-obbligazioni").alternates!.languages).sort()).toEqual(Object.keys(page).sort());
  });
  it("a broker listed in several markets links its language versions", () => {
    const shared = ids("it").find((id) => ids("fr").includes(id) && ids("de").includes(id));
    expect(shared).toBeTruthy();
    const page = (brokerMetadata("it", shared!, "X", ["it", "fr", "de"], true).alternates?.languages ?? {}) as Record<string, string>;
    const e = site(brokerPath("it", shared!));
    expect(Object.keys(e.alternates!.languages).sort()).toEqual(Object.keys(page).sort());
  });
});
