// Multi-language consistency checks (static, no database): pure functions used by scripts/i18n-audit.ts and the
// i18n tests. Information only; nothing here changes a page.

import { LOCALE, LOCALES, T, type Locale } from "./locales";

/** Keys of the public word list that one language has and another lacks (English is a deliberate subset). */
export function missingWordKeys(): { locale: Locale; missing: string[] }[] {
  const all = new Set<string>();
  for (const l of LOCALES) for (const k of Object.keys(T[l])) all.add(k);
  return LOCALES.map((l) => ({ locale: l, missing: [...all].filter((k) => !(k in T[l])) })).filter((x) => x.missing.length > 0);
}

const EN_STOP = ["the", "and", "of", "is", "are", "with", "for", "you", "your", "this", "that", "from", "which", "how", "what", "can", "when", "not"];
const STOP: Record<Locale, string[]> = {
  it: ["il", "di", "che", "per", "con", "una", "non", "sono", "della", "delle", "come", "dei", "gli", "alla", "anche"],
  fr: ["le", "de", "des", "les", "une", "est", "pour", "avec", "que", "qui", "dans", "sur", "pas", "vous", "votre"],
  de: ["der", "die", "das", "und", "ist", "nicht", "mit", "für", "den", "von", "ein", "eine", "auf", "sie", "zu"],
};

export const visibleText = (html: string) =>
  html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

/** Sentences (split on . ! ? and line ends) that look English inside a page in another language. */
export function englishSentences(html: string, l: Locale): string[] {
  const out: string[] = [];
  for (const s of visibleText(html).split(/(?<=[.!?])\s+/)) {
    const w = s.toLowerCase().match(/[a-zà-ÿ']+/g) ?? [];
    if (w.length < 6) continue;
    const en = w.filter((x) => EN_STOP.includes(x)).length;
    const own = w.filter((x) => STOP[l].includes(x)).length;
    if (en >= 3 && en > own * 2) out.push(s.slice(0, 140));
  }
  return out;
}

const MONTHS: Record<Locale, string[]> = {
  it: ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  de: ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"],
};

/** Localised month names written as a date ("3 novembre 2026"): the open question about non-English dates. */
export function localisedDates(html: string, l: Locale): string[] {
  const re = new RegExp(`\\b\\d{1,2}\\.?\\s+(?:${MONTHS[l].join("|")})\\s+\\d{4}\\b`, "gi");
  return visibleText(html).match(re) ?? [];
}

/** Decimal formats in text: a point decimal in a language that writes a comma (or the reverse), like "3.5 %". */
export function wrongDecimals(html: string): string[] {
  return (visibleText(html).match(/\b\d{1,2}\.\d{1,3}\s?%/g) ?? []).slice(0, 5);
}

export type Meta = { locale: Locale; slug: string; seoTitle: string; metaDescription: string };

/** Title and description problems: outside the length window, or the same text on two pages of one language. */
export function metaIssues(items: Meta[]) {
  const long = items.filter((i) => i.seoTitle.length > 65).map((i) => `${i.locale}/${i.slug} title ${i.seoTitle.length}`);
  const short = items.filter((i) => i.seoTitle.length < 20).map((i) => `${i.locale}/${i.slug} title ${i.seoTitle.length}`);
  const dLong = items.filter((i) => i.metaDescription.length > 165).map((i) => `${i.locale}/${i.slug} desc ${i.metaDescription.length}`);
  const dShort = items.filter((i) => i.metaDescription.length < 70).map((i) => `${i.locale}/${i.slug} desc ${i.metaDescription.length}`);
  const dup = (f: (i: Meta) => string) => {
    const seen = new Map<string, string[]>();
    for (const i of items) seen.set(`${i.locale}|${f(i).trim().toLowerCase()}`, [...(seen.get(`${i.locale}|${f(i).trim().toLowerCase()}`) ?? []), i.slug]);
    return [...seen.entries()].filter(([, v]) => v.length > 1).map(([k, v]) => `${k.split("|")[0]}: ${v.join(", ")}`);
  };
  return { long, short, dLong, dShort, dupTitles: dup((i) => i.seoTitle), dupDescriptions: dup((i) => i.metaDescription) };
}

export type Alt = { canonical?: string; languages?: Record<string, string> };

/**
 * hreflang checks over a set of pages (path -> its alternates): every page lists itself, every listed page lists
 * it back, and an x-default is present. Returns one line per problem.
 */
export function hreflangProblems(pages: Record<string, Alt>): string[] {
  const out: string[] = [];
  for (const [path, a] of Object.entries(pages)) {
    const langs = a.languages ?? {};
    if (!Object.keys(langs).length) continue;
    if (a.canonical && a.canonical !== path) out.push(`${path}: canonical ${a.canonical} differs from its own address`);
    if (!Object.values(langs).includes(path)) out.push(`${path}: does not list itself in hreflang`);
    if (!langs["x-default"]) out.push(`${path}: no x-default`);
    for (const target of new Set(Object.values(langs))) {
      if (target === path) continue;
      const back = pages[target]?.languages;
      if (!back) out.push(`${path}: lists ${target}, which has no hreflang set`);
      else if (!Object.values(back).includes(path)) out.push(`${path}: ${target} does not list it back`);
    }
  }
  return out;
}

export const htmlLang = (l: Locale) => LOCALE[l].hreflang;
