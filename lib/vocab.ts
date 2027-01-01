import { issuerKey } from "./ranking";
import { SECTORS, UNCLASSIFIED } from "./sectors";

// One place that turns the free-text labels of the bond copy into the closed vocabulary the site uses (31 Dec 2026, ontology audit).
// Pure functions, no database. A value that is not recognised comes back as null: never a guess. See docs/ontology-31-dec-2026.md.
// NOT yet wired into ranking or classification: that would change which bonds are grouped or classified (needs the owner's decision).

/** Display name of an issuer: trims and collapses spaces only. Case, acronyms (EBRD, UBS GROUP AG) and legal suffixes (S.A.) are left as written; spellings are matched by issuerId, not rewritten. */
export function issuerLabel(raw: string | null | undefined): string | null {
  const v = (raw ?? "").replace(/\s+/g, " ").trim();
  return v || null;
}

/** The one key under which spellings of the same issuer meet (same rule the ranking uses to count issuers). */
export const issuerId = (raw: string | null | undefined): string | null => {
  const name = issuerLabel(raw);
  return name ? issuerKey({ issuer: name, isin: "" }) : null;
};

const SECTOR_ALIASES: Record<string, (typeof SECTORS)[number]> = {
  government: "Government & agencies", governments: "Government & agencies", sovereign: "Government & agencies", agency: "Government & agencies",
  agencies: "Government & agencies", "government and agencies": "Government & agencies", financial: "Financials", banks: "Financials", insurance: "Financials",
  industrial: "Industrials", "consumer discretionary": "Consumer discretionary", "consumer staples": "Consumer staples", healthcare: "Health care",
  "health care": "Health care", tech: "Technology", "information technology": "Technology", telecom: "Communication services", telecoms: "Communication services",
  utility: "Utilities", material: "Materials", "real estate": "Real estate", property: "Real estate",
};
/** One of the twelve sectors of lib/sectors.ts, or UNCLASSIFIED when the label is empty or unknown. */
export function sectorLabel(raw: string | null | undefined): (typeof SECTORS)[number] | typeof UNCLASSIFIED {
  const k = (raw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!k) return UNCLASSIFIED;
  return SECTORS.find((s) => s.toLowerCase() === k) ?? SECTOR_ALIASES[k] ?? UNCLASSIFIED;
}

// The copy uses "UK" (not ISO) and "Turkiye" (ASCII). Explicit aliases, so the result never depends on the ICU build of Node.
const COUNTRY_CODE_FIX: Record<string, string> = { UK: "GB", EL: "GR" };
const NAME_ALIASES: Record<string, string> = {
  turkey: "TR", turkiye: "TR", "czech republic": "CZ", czechia: "CZ", "united kingdom": "GB", "great britain": "GB", england: "GB", uk: "GB",
  "united states": "US", "united states of america": "US", usa: "US", "south korea": "KR", "korea, republic of": "KR", russia: "RU", "russian federation": "RU",
  "ivory coast": "CI", "cote d'ivoire": "CI", "hong kong sar": "HK", "north macedonia": "MK", macedonia: "MK", holland: "NL",
};
const NAMES = new Intl.DisplayNames(["en"], { type: "region" });
// Not countries: international ISIN prefixes, "FX" of the feed, and retired ISO codes (DD, YU, SU ...). "NA" is Namibia by name, but a bare "NA" in the feed means "not available" (below).
const NOT_COUNTRY = new Set(["XS", "EU", "XA", "XB", "XC", "XD", "XF", "XK", "QS", "QW", "QZ", "CS", "ZZ", "OO", "AA", "FX", "DD", "YU", "SU", "SF", "NT", "TP", "YD", "ZR", "BU", "VD", "AN"]);
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
let byName: Map<string, string> | null = null;
const nameMap = () => {
  if (byName) return byName;
  byName = new Map();
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const c = String.fromCharCode(a, b);
    if (NOT_COUNTRY.has(c)) continue;
    try { const n = NAMES.of(c); if (n && n !== c) byName.set(fold(n), c); } catch { /* not a region */ }
  }
  return byName;
};
/** ISO 3166 alpha-2 code from a code or an English name; null when it is neither. A bare "NA" is read as "not available", Namibia only by name. */
export function countryCode(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (/^[A-Za-z]{2}$/.test(v)) {
    const u = v.toUpperCase();
    if (u === "NA") return null;
    const c = COUNTRY_CODE_FIX[u] ?? u;
    if (NOT_COUNTRY.has(c)) return null;
    try { const n = NAMES.of(c); return n && n !== c ? c : null; } catch { return null; }
  }
  const f = fold(v);
  return NAME_ALIASES[f] ?? nameMap().get(f) ?? null;
}
/** Official English country name for a code or name, or null. */
export const countryLabel = (raw: string | null | undefined): string | null => { const c = countryCode(raw); return c === "TR" ? "Türkiye" : c ? NAMES.of(c) ?? null : null; };

/** ISO 4217 code in capitals (EUR, USD); null when it is not three letters. */
export const currencyCode = (raw: string | null | undefined): string | null => { const v = (raw ?? "").trim().toUpperCase(); return /^[A-Z]{3}$/.test(v) ? v : null; };

export const SENIORITY_LIST = ["Secured", "Senior", "Senior Non-Preferred", "Senior Subordinated", "Junior Subordinated"] as const;
/** The seniority spelling of the closed list (case and spacing ignored); null when unknown. */
export function seniorityLabel(raw: string | null | undefined): (typeof SENIORITY_LIST)[number] | null {
  const k = (raw ?? "").trim().toLowerCase().replace(/[\s_-]+/g, " ");
  return SENIORITY_LIST.find((s) => s.toLowerCase().replace(/-/g, " ") === k) ?? null;
}

const GRADES = ["AAA", "AA+", "AA", "AA-", "A+", "A", "A-", "BBB+", "BBB", "BBB-", "BB+", "BB", "BB-", "B+", "B", "B-", "CCC+", "CCC", "CCC-", "CC", "C", "D"] as const;
/** S&P-style grade in capitals; "NV" (not valued), "NR" and other non-grades give null. Moody's letters are not converted here (lib/ratings.ts does that). */
export const gradeLabel = (raw: string | null | undefined): string | null => { const v = (raw ?? "").trim().toUpperCase(); return (GRADES as readonly string[]).includes(v) ? v : null; };

/** Groups the values that read the same once spelling is cleaned; returns only the groups with more than one spelling. */
export function variantGroups(values: (string | null | undefined)[], key: (v: string) => string | null): { key: string; variants: string[]; count: number }[] {
  const by = new Map<string, Map<string, number>>();
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const k = key(raw);
    if (!k) continue;
    const m = by.get(k) ?? new Map<string, number>();
    m.set(raw, (m.get(raw) ?? 0) + 1);
    by.set(k, m);
  }
  return [...by].filter(([, m]) => m.size > 1).map(([k, m]) => ({ key: k, variants: [...m.keys()].sort(), count: [...m.values()].reduce((a, b) => a + b, 0) })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
