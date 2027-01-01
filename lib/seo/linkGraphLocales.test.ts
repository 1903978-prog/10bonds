import { existsSync } from "node:fs";
import nodePath from "node:path";
import * as React from "react";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { comparisonBySlug, COMPARISONS } from "./comparisons";
import { CALCULATORS } from "./calculators";
import { SITE_URL } from "./crawl";
import { SEED_GUIDES } from "./guidesSeed";
import { EN_GUIDES } from "./guidesEn";
import { enPath } from "./knowledgeEn";
import { isLocale, LOCALE, LOCALES, pathOf, sectionOf, type Locale } from "./locales";
import { CURVE_TEXT } from "./yieldCurves";
import { BUND_CURVE_TEXT } from "./bundCurve";
import { INSIGHTS_TEXT } from "./insights";
import { BOND_MAP_TEXT } from "./bondMap";
import type { Guide } from "./store";

// The IT/FR/DE guides live in the database. Here the seed articles stand in as its rows (no database), and the real guide
// page, its <head> and the sitemap are run on them: links, orphans, canonical and hreflang (01 Jan 2027).

const rows = vi.hoisted(() => ({ guides: [] as unknown[] }));
vi.mock("./site", async (original) => {
  const real = await original<typeof import("./site")>();
  const { comparisonPages: _unused, ...rest } = real;
  const { allComparisons } = await import("./comparisons");
  const all = rows.guides as Guide[];
  return {
    ...rest,
    publishedGuides: async (l: Locale | null = null) => all.filter((g) => !l || g.locale === l),
    publishedGuide: async (l: Locale, slug: string) => all.find((g) => g.locale === l && g.slug === slug) ?? null,
    publicPeople: async () => [],
    // No bonds: comparison pages are "not public", so links to them must become plain text.
    comparisonPages: async () => ({ pages: allComparisons([]), asOf: null, source: "live" }),
  };
});
vi.mock("../accounts", async (original) => ({ ...(await original<object>()), accountsConfigured: () => true }));
vi.mock("../currentUser", () => ({ currentUser: async () => null }));
vi.mock("../brokers/store", () => ({ loadPublicData: async () => ({ countries: { it: { published: false }, fr: { published: false }, de: { published: false } } }) }));
vi.mock("../brokers/view", () => ({ countryView: () => ({ rows: [] }) }));

const bySlug = new Map<string, Guide>();
SEED_GUIDES.forEach((s, i) => {
  bySlug.set(`${s.locale}/${s.slug}`, {
    id: i + 1, locale: s.locale, translationGroup: s.group ?? s.topic, machineTranslated: false, slug: s.slug, title: s.title, seoTitle: s.seoTitle, metaDescription: s.metaDescription,
    primaryKeyword: s.primaryKeyword, relatedKeywords: s.relatedKeywords, relatedSlugs: s.relatedSlugs, bodyHtml: s.bodyHtml, status: "published", noindex: false, canonicalUrl: null,
    authorId: null, reviewerId: null, publishedAt: "2026-10-18T00:00:00Z", reviewedAt: null, createdAt: "2026-10-18T00:00:00Z", updatedAt: "2026-10-18T00:00:00Z",
  } as Guide);
});
// The app compiles JSX with the automatic runtime; vitest here does not, so the pages find React as a global.
vi.stubGlobal("React", React);
const GUIDES = [...bySlug.values()];
rows.guides.push(...GUIDES);

const page = await import("@/app/[lang]/[section]/[slug]/page");
const sectionPage = (await import("@/app/[lang]/[section]/page")).default;
const sitemap = (await import("@/app/sitemap")).default;

const pathOfGuide = (g: Guide) => pathOf(g.locale, "guides", g.slug);
const props = (g: Guide) => ({ params: Promise.resolve({ lang: g.locale, section: LOCALE[g.locale].seg.guides, slug: g.slug }), searchParams: Promise.resolve({}) });

async function render(g: Guide): Promise<string> {
  const el = (await page.default(props(g))) as ReactElement<object>;
  const tree = await (el.type as (p: object) => Promise<ReactElement>)(el.props);
  return renderToStaticMarkup(createElement("div", null, tree));
}

// "/plans" is a redirect in next.config; a fixed address is known when app/ holds its page file.
const STATIC = new Set(["/plans", ...EN_GUIDES.map((g) => enPath(g.slug))]);
const hasPageFile = (p: string) => existsSync(nodePath.resolve(__dirname, "../../app", `.${p}`, "page.tsx"));
/** Does this site path exist for the public? */
function known(path: string): boolean {
  if (STATIC.has(path) || hasPageFile(path)) return true;
  const [lang, seg, slug, more] = path.slice(1).split("/");
  if (!isLocale(lang) || more) return false;
  if (!seg) return true;
  const s = sectionOf(lang, seg);
  if (!s) return false;
  if (!slug) return true;
  if (s === "guides") return bySlug.has(`${lang}/${slug}`);
  if (s === "bonds") return !!comparisonBySlug(lang, slug);
  if (s === "tools") return [CALCULATORS, CURVE_TEXT, BUND_CURVE_TEXT, INSIGHTS_TEXT, BOND_MAP_TEXT].some((t) => t[lang].slug === slug);
  return false;
}
const links = (html: string) => [...html.matchAll(/<a\b[^>]*\bhref="(\/[^"#?]*)/g)].map((m) => m[1].replace(/\/+$/, "") || "/");

describe("IT/FR/DE guide link graph (seed rows as the database)", () => {
  it("covers every language", () => {
    for (const l of LOCALES) expect(GUIDES.filter((g) => g.locale === l).length).toBeGreaterThan(5);
    expect(COMPARISONS.length).toBeGreaterThan(0);
  });

  it("every internal link of a rendered guide page leads to a known page, and no guide is an orphan", async () => {
    const broken: string[] = [];
    const inbound = new Set<string>();
    // The guide list of each language is how a guide with no link from another guide is still reached.
    for (const l of LOCALES) {
      const hub = renderToStaticMarkup(await sectionPage({ params: Promise.resolve({ lang: l, section: LOCALE[l].seg.guides }) }));
      for (const href of links(hub)) {
        if (!known(href)) broken.push(`${pathOf(l, "guides")} -> ${href}`);
        inbound.add(href);
      }
    }
    for (const g of GUIDES) {
      for (const href of links(await render(g))) {
        if (!known(href)) broken.push(`${pathOfGuide(g)} -> ${href}`);
        if (href !== pathOfGuide(g)) inbound.add(href);
      }
    }
    expect([...new Set(broken)]).toEqual([]);
    expect(GUIDES.map(pathOfGuide).filter((p) => !inbound.has(p))).toEqual([]);
  }, 60_000);

  it("canonical is the page itself and every hreflang is returned by the other version", async () => {
    const heads = new Map<string, Record<string, string>>();
    for (const g of GUIDES) {
      const alt = (await page.generateMetadata(props(g))).alternates!;
      expect(alt.canonical).toBe(pathOfGuide(g));
      heads.set(pathOfGuide(g), (alt.languages ?? {}) as Record<string, string>);
    }
    const problems: string[] = [];
    for (const [path, langs] of heads) {
      for (const [code, href] of Object.entries(langs)) {
        if (code === "x-default") continue;
        if (code === "en") {
          if (!EN_GUIDES.some((e) => enPath(e.slug) === href)) problems.push(`${path}: unknown English ${href}`);
        } else if (!Object.values(heads.get(href) ?? {}).includes(path)) problems.push(`${path} -> ${href}: no return link`);
      }
    }
    expect(problems).toEqual([]);
  }, 60_000);

  it("the sitemap lists every guide and its language versions are reciprocal across en/it/fr/de", async () => {
    const entries = await sitemap();
    const map = new Map(entries.map((e) => [e.url, (e.alternates?.languages ?? {}) as Record<string, string>]));
    for (const g of GUIDES) expect(map.has(SITE_URL + pathOfGuide(g))).toBe(true);
    const problems: string[] = [];
    for (const [url, langs] of map) {
      for (const [code, href] of Object.entries(langs)) {
        if (code === "x-default" || href === url) continue;
        if (!Object.values(map.get(href) ?? {}).includes(url)) problems.push(`${url} -> ${href}`);
      }
    }
    expect(problems).toEqual([]);
    for (const p of ["/terms", "/privacy", "/about", "/disclaimer"]) expect(entries.find((e) => e.url === SITE_URL + p)?.lastModified).toMatch(/^2026-/);
  }, 60_000);
});
