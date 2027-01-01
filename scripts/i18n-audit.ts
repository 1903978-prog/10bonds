// Multi-language audit of the static content (guides, calculators, word lists, alternates). Prints counts as JSON.
// Usage: npx vite-node -c vitest.config.ts scripts/i18n-audit.ts
import { SEED_GUIDES } from "../lib/seo/guidesSeed";
import { META_FIXES } from "../lib/seo/guidesDepth";
import { EN_GUIDES } from "../lib/seo/guidesEn";
import { englishSentences, localisedDates, metaIssues, missingWordKeys, wrongDecimals, type Meta } from "../lib/seo/i18nAudit";
import { LOCALES, LOCALE, pathOf, type Section } from "../lib/seo/locales";
import { CALCULATORS } from "../lib/seo/calculators";
import { COMPARISONS } from "../lib/seo/comparisons";
import { CALCULATOR_EN, enPath } from "../lib/seo/knowledgeEn";
import { sectionPath, methodologyPath } from "../lib/brokers/content";
import { curvePath } from "../lib/seo/yieldCurves";
import { insightsPath } from "../lib/seo/insights";
import { bondMapPath } from "../lib/seo/bondMap";
import { bundCurvePath } from "../lib/seo/bundCurve";

const items = SEED_GUIDES.map((g) => {
  const fix = META_FIXES.find((f) => f.locale === g.locale && f.slug === g.slug);
  return { ...g, seoTitle: fix?.seoTitle ?? g.seoTitle, metaDescription: fix?.metaDescription ?? g.metaDescription };
});
const groups = new Map<string, Set<string>>();
for (const g of items) {
  const k = g.group ?? g.topic;
  groups.set(k, new Set([...(groups.get(k) ?? []), g.locale]));
}
for (const e of EN_GUIDES) groups.set(e.group, new Set([...(groups.get(e.group) ?? []), "en"]));
const gaps = [...groups.entries()].map(([k, s]) => ({ group: k, missing: [...LOCALES, "en"].filter((l) => !s.has(l)) })).filter((x) => x.missing.length);
const meta: Meta[] = items.map((g) => ({ locale: g.locale, slug: g.slug, seoTitle: g.seoTitle, metaDescription: g.metaDescription }));
const mi = metaIssues(meta);
const eng = items.flatMap((g) => englishSentences(g.bodyHtml, g.locale).map((s) => `${g.locale}/${g.slug}: ${s}`));
const dates = items.flatMap((g) => localisedDates(g.bodyHtml, g.locale).map((s) => `${g.locale}/${g.slug}: ${s}`));
const dec = items.flatMap((g) => wrongDecimals(g.bodyHtml).map((s) => `${g.locale}/${g.slug}: ${s}`));
const known = new Set<string>(["/", "/pricing", "/widget", "/disclaimer", "/about", "/terms", "/privacy", "/cookies", "/legal-notice", "/knowledge", "/knowledge/bonds", "/methodology", "/ranking-methodology", "/selection-methodology", "/how-we-calculate"]);
for (const l of LOCALES) {
  known.add(`/${l}`);
  known.add(sectionPath(l)); known.add(methodologyPath(l));
  for (const sec of ["guides", "bonds", "tools", "method", "team", "knowledge"] as Section[]) known.add(pathOf(l, sec));
  known.add(pathOf(l, "tools", CALCULATORS[l].slug));
  for (const d of COMPARISONS) known.add(pathOf(l, "bonds", d.text[l].slug));
}
for (const l of [...LOCALES, "en"] as const) [curvePath, insightsPath, bondMapPath, bundCurvePath].forEach((f) => known.add(f(l)));
known.add(enPath(CALCULATOR_EN.slug));
for (const g of items) known.add(pathOf(g.locale, "guides", g.slug));
for (const e of EN_GUIDES) known.add(enPath(e.slug));
const links: string[] = [];
const crossLang: string[] = [];
for (const g of items) {
  for (const m of g.bodyHtml.matchAll(/href="(\/[^"#?]*)/g)) {
    const h = m[1].replace(/\/$/, "") || "/";
    if (!known.has(h) && !/^\/(it|fr|de)\/(bonds|obbligazioni|obligations|anleihen)\/[A-Z0-9]{12}$/.test(h)) links.push(`${g.locale}/${g.slug} -> ${h}`);
    const other = LOCALES.find((x) => x !== g.locale && h.startsWith(`/${x}/`));
    if (other) crossLang.push(`${g.locale}/${g.slug} -> ${h}`);
  }
}
const relBroken = items.flatMap((g) => g.relatedSlugs.filter((r) => !items.some((x) => x.locale === g.locale && x.slug === r)).map((r) => `${g.locale}/${g.slug} related ${r}`));
const out = {
  brokenInternalLinks: links.length, brokenInternalLinkList: links.slice(0, 40), linksToOtherLanguage: crossLang.length, crossLangList: crossLang.slice(0, 20), relatedSlugsMissing: relBroken.length, relBroken,
  guides: { total: items.length, perLocale: Object.fromEntries(LOCALES.map((l) => [l, items.filter((g) => g.locale === l).length])), en: EN_GUIDES.length, groups: groups.size, groupsWithGaps: gaps.length },
  gaps,
  wordKeysMissing: missingWordKeys(),
  meta: Object.fromEntries(Object.entries(mi).map(([k, v]) => [k, v.length])),
  metaDetail: mi,
  englishSentencesInOtherLanguages: eng.length,
  englishSample: eng.slice(0, 25),
  localisedMonthDates: dates.length,
  localisedMonthSample: dates.slice(0, 15),
  pointDecimalPercent: dec.length,
  pointDecimalSample: dec.slice(0, 15),
};
console.log(JSON.stringify(out, null, 1));
