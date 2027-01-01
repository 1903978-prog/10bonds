import type { Metadata } from "next";
import { enGuideByGroup, enPath, withEnglish } from "./knowledgeEn";
import { LOCALE, LOCALES, pathOf, type Locale } from "./locales";
import { guideAlternates } from "./site";
import type { Guide } from "./store";

// One place that decides the hreflang set of a guide, so the page's <link rel="alternate"> tags and the sitemap
// list exactly the same addresses (they used to differ: the sitemap had no English version and no x-default).

/** Language versions of a guide, plus its English version on /knowledge when there is one. */
export function guideWithEnglish(g: Guide, siblings: Guide[]): Metadata["alternates"] {
  const base = guideAlternates(g, siblings);
  const en = enGuideByGroup(g.translationGroup);
  if (!en || g.noindex) return base;
  return { ...base, languages: { ...(base?.languages ?? { [LOCALE[g.locale].hreflang]: pathOf(g.locale, "guides", g.slug) }), en: enPath(en.slug), "x-default": enPath(en.slug) } };
}

/** The Italian/French/German versions of an English guide that are published, as paths. */
export function languageVersionsOf(group: string, guides: Guide[]): Partial<Record<Locale, string>> {
  return Object.fromEntries(guides.filter((g) => g.translationGroup === group && !g.noindex).map((g) => [g.locale, pathOf(g.locale, "guides", g.slug)]));
}

/** hreflang set of an English guide page. */
export const enGuideAlternates = (slug: string, group: string, guides: Guide[]): Metadata["alternates"] => withEnglish(enPath(slug), enPath(slug), languageVersionsOf(group, guides));

/** hreflang paths made absolute for the sitemap. */
export function absoluteLanguages(alt: Metadata["alternates"], site: string): Record<string, string> {
  return Object.fromEntries(Object.entries((alt?.languages ?? {}) as Record<string, string>).map(([k, v]) => [k, v.startsWith("http") ? v : site + v]));
}

export const ALL_HREFLANG = LOCALES.map((l) => LOCALE[l].hreflang);
