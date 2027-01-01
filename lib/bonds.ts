import { classifyRow } from "./classify";
import postgres from "postgres";
import { metered } from "./readMeter";
import { retrying } from "./dbRetry";
import { cleanPgUrl } from "./pgUrl";
import type { PublicBond } from "./types";
import { SAMPLE_BONDS } from "./sample-bonds";
import { hasRealRating } from "./ratings";
import { correctedMin } from "./minOverrides";
import { dormantReason } from "./dormant";
import { applyFilter, DEFAULT_FILTER, minInvestmentOf, type BondFilter } from "./bondFilter";
import { couponTypeOf } from "./bondFacts";
import { summarise, plainReason, NO_REASON, type Cur, type FreshRow, type NotRefreshedBond } from "./priceFreshness";
import { lastTradingDay, tradingDaysBetween } from "./tradingCalendar";
import { judge, missingColumns, type DataHealth } from "./dataHealth";
import { cleanSd, findOutliers, OUTLIER_SD, type Outlier } from "./outliers";
import { liveOutlierSd } from "./riskPremium/store";
import { CACHE_MS as WINDOW_CACHE_MS, onWindowRefresh } from "./idleWindow";
import { screenPrices, type FlaggedBond, type PriceMeta } from "./priceIntegrity";
import { newestQuote as newestQuoteOf, priceStale, PORTFOLIO_SPEC } from "./portfolioSpec";

// The public site only ever READS one table, with a read-only login.
// It has no connection details for the main app and no way to write anywhere.
let sql: ReturnType<typeof postgres> | null = null;
function db() {
  if (!process.env.DATABASE_URL) return null;
  sql ??= metered(retrying(postgres(cleanPgUrl(process.env.DATABASE_URL), { ssl: "require", max: 6, idle_timeout: 20, prepare: false }), "bonds"), "bonds");   // 13 Dec 2026: read meter (lib/readMeter.ts)
  return sql;
}

// The copy changes once a week (Mondays; owner decision 31 Dec 2026), so one read an hour is plenty (and keeps the database asleep most of the time).
// The copy is renewed in every 2-hour window (lib/idleWindow.ts) unless it was read in the last 5 minutes; a request only starts a reload when the window is overdue.
const CACHE_MS = 7 * 60 * 60 * 1000;       // 05 Dec 2026 (cost programme): longer than the 6-hour window, so a request never reloads the whole table between two windows
const RENEW_MS = 5 * 60 * 1000;
// `rated` is every bond the site may show before the outlier rule; the rule's result is kept per number of standard
// deviations (the admin can preview other values), and cleared with the hourly reload.
let cache: { at: number; builtFrom?: string | null; rated: PublicBond[]; source: "live" | "sample"; unrated: number; total: number; priceFlagged: FlaggedBond[]; bySd: Map<number, { bonds: PublicBond[]; outliers: Outlier[] }> } | null = null;

/** The number of standard deviations users get (admin setting), or the default when it cannot be read. */
export async function currentOutlierSd(): Promise<number> {
  return liveOutlierSd().catch(() => OUTLIER_SD.default);
}

function outlierCut(sd: number) {
  const c = cache!;
  const k = cleanSd(sd);
  let hit = c.bySd.get(k);
  if (!hit) {
    const outliers = c.source === "sample" ? [] : findOutliers(c.rated, k);
    const gone = new Set(outliers.map((o) => o.bond.isin));
    hit = { bonds: gone.size ? c.rated.filter((b) => !gone.has(b.isin)) : c.rated, outliers };
    c.bySd.set(k, hit);
  }
  return hit;
}

export type BondSource = { bonds: PublicBond[]; source: "live" | "sample"; asOf: string | null };

/** EUR bonds, any minimum size: what every page shows unless the visitor picks other filters. */
export async function loadBonds(): Promise<BondSource> {
  return loadBondsFor(DEFAULT_FILTER);
}

/** The bonds for one choice of currency and minimum order size. */
export async function loadBondsFor(f: BondFilter, sd?: number): Promise<BondSource> {
  const all = await loadAllBonds(sd);
  // The same filter on the same copy gives the same array (it is the key of the per-copy caches that other modules keep).
  let byFilter = filtered.get(all.bonds);
  if (!byFilter) filtered.set(all.bonds, (byFilter = new Map()));
  const fk = `${f.currency}|${f.size}`;
  let bonds = byFilter.get(fk);
  if (!bonds) byFilter.set(fk, (bonds = applyFilter(all.bonds, f)));
  return withAsOf(bonds, all.source);
}
const filtered = new WeakMap<object, Map<string, PublicBond[]>>();

async function loadAllBonds(sd?: number): Promise<BondSource> {
  const k = sd ?? (await currentOutlierSd());
  await ensureLoaded();
  return withAsOf(outlierCut(k).bonds, cache!.source);
}

// One read at a time: before this, every request that found the copy missing (after a restart) or an hour old read and
// processed the whole table itself, so a busy minute held a dozen copies in memory and stalled the server. Now the first
// asker reads, the others wait for that read, and an hour-old copy keeps being served while the new one is read.
let loading: Promise<void> | null = null;
function startReload(): Promise<void> {
  loading ??= reload().finally(() => { loading = null; });
  return loading;
}
// 09 Dec 2026 (Neon cost order): the whole table (select *, about 9 MB) was re-read in every 6-hour window although it only changes when the data job writes.
// Now each reload first reads a one-row fingerprint of the table (row count, newest yield date, newest price date, today's date) BEFORE its select, and keeps it
// with the copy. The window reads a fresh fingerprint; if it equals the copy's and the copy is under 12 h old, the copy is kept and only its age is renewed.
// The fingerprint is read raw (never a memoised report) and taken by the reload itself, so a reload that was already running cannot be credited with newer data.
// Today's date is part of it, so the date rules (matured bonds, stale prices) are re-applied every day. Any doubt (no value, a failed read) reloads as before.
const SKIP_MAX_AGE_MS = 12 * 60 * 60 * 1000;
let builtAt: number | null = null; // when the current live copy was read (a renewal by the window does not move it)
async function tableFingerprint(): Promise<string | null> {
  const client = db();
  if (!client) return null;
  const [r] = await client`select count(*)::text as c, max(ytm_as_of)::text as y, max(price_as_of)::text as p, current_date::text as d from public_bonds`;
  return r ? `${r.c}|${r.y ?? ""}|${r.p ?? ""}|${r.d}` : null;
}
onWindowRefresh(async () => {
  if (!cache || Date.now() - cache.at < RENEW_MS) return;
  const fp = await tableFingerprint().catch(() => null);
  if (fp && cache.builtFrom === fp && builtAt !== null && Date.now() - builtAt < SKIP_MAX_AGE_MS) { cache.at = Date.now(); return; }
  await startReload();
});
async function ensureLoaded(): Promise<void> {
  if (!cache) return startReload();
  if (Date.now() - cache.at >= CACHE_MS) startReload().catch((e) => console.error("[bonds] refresh failed:", (e as Error).message));
}

async function reload() {

  const client = db();
  if (!client) {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_SAMPLE_DATA !== "1") {
      throw new Error("Bond data is not connected yet.");
    }
    cache = { at: Date.now(), rated: SAMPLE_BONDS.filter(hasRealRating), source: "sample", unrated: 0, total: SAMPLE_BONDS.length, priceFlagged: [], bySd: new Map() };
    return;
  }

  // Taken before the select (see the window above): the copy is at least as new as this fingerprint.
  const builtFrom = await tableFingerprint().catch(() => null);
  // Every column the copy has (min_denomination / min_lot arrive with a later export); filters are applied below.
  // Bonds whose cash flows the main app could not model (inflation-linked, step-up, floating) are left out.
  // 13 Dec 2026 (Livio: "load only the columns needed"): the copy has ~80 columns; the site uses SITE_COLUMNS. Only those that exist are read,
  // so a column the copy gains later (dormant, coupon_type ...) is picked up without a change here. Rows and filters are unchanged.
  const cols = await siteColumns(client);
  if (!cols.length) throw new Error("Bond table columns could not be read (public.public_bonds not visible)");
  const rows = (await client`
    select ${client(cols)} from public_bonds
    where gross_ytm is not null and modified_duration is not null
      and (maturity is null or maturity > current_date)
  `);
  // A renamed or dropped column would turn into blanks (no rating, no maturity) without any error: refuse instead.
  const missing = rows.length ? missingColumns(rows.columns.map((c) => c.name)) : [];
  if (missing.length) throw new Error(`Bond table is missing columns: ${missing.join(", ")}`);
  const modelled = rows.filter((r) => r.structure_modelled !== false);
  // Imported seniority (admin switch, lib/bondImportDb.ts) only fills bonds whose copy has none; the copy's own value always wins.
  const importedSeniority = await import("./bondImportTables").then((m) => m.importedSeniorityMap()).catch(() => new Map<string, string>());
  const mapped = modelled.map((r) => rowToBond(r, importedSeniority));
  // Bonds with a minimum above 200,000 EUR / USD stay in the database but are dormant: never shown or used (the owner, 21/10/2026).
  const bonds: PublicBond[] = mapped.filter((b) => !dormantReason(b, b.flaggedDormant)).map(({ flaggedDormant: _, ...b }) => b);
  // Unrated bonds never appear on the site (the owner, 18/10/2026).
  // A price that fails the sanity checks (lib/priceIntegrity.ts) keeps the bond out of every ranking; the admin sees the list.
  const meta = new Map<string, PriceMeta>(modelled.map((r) => [r.isin, priceMetaOf(r)]));
  const screened = screenPrices(dropStale(bonds), meta, newestQuote(bonds));
  const current = screened.ok;
  // Stored credit analysis (app.bond_credit_analysis): the effective grade rides on the bond so every solver can apply the portfolio's minimum grade.
  const credit = await import("./creditAnalysisDb").then((m) => m.effectiveGradesOrNone());
  const rated = current.filter(hasRealRating).map((b) => (credit[b.isin]?.effectiveGrade ? { ...b, creditGrade: credit[b.isin].effectiveGrade } : b));
  // Likely subordinated or hybrid bonds (by name, or a statistical yield outlier) are left out too, in outlierCut (the owner, 20/10/2026).
  const [{ total }] = await client`select count(*)::int total from public_bonds`;
  builtAt = Date.now();
  cache = { at: builtAt, builtFrom, rated, source: "live", unrated: current.length - rated.length, total: Number(total), priceFlagged: screened.flagged, bySd: new Map() };
}

/** Every column rowToBond, classifyRow, priceMetaOf and the column check read (some arrive with a later export). */
export const SITE_COLUMNS = [
  "isin", "name", "issuer", "country", "currency", "coupon", "maturity", "rating_sp", "rating_moodys", "rating_fitch", "rating_resolved",
  "gross_ytm", "modified_duration", "ytm_as_of", "price_as_of", "lr_score", "min_denomination", "min_lot", "clean_price", "high_52w", "low_52w",
  "coupon_type", "structure_modelled", "seniority", "issue_date", "callable", "call_date", "dormant",
  "industry", "issuer_country", "issuer_sector", "issuer_type", "price_source", "price_stale", "price_confirmed",
] as const;
/** The SITE_COLUMNS present in the copy, in SITE_COLUMNS order. Pure. */
export function siteColumnsOf(present: Iterable<string>): string[] { const have = new Set(present); return SITE_COLUMNS.filter((c) => have.has(c)); }
// One small catalogue read per reload (the column names only).
async function siteColumns(client: NonNullable<ReturnType<typeof db>>): Promise<string[]> {
  const r = await client`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'public_bonds'`;
  return siteColumnsOf(r.map((x) => String(x.column_name)));
}

/** One `public_bonds` row as the site's bond (flaggedDormant = the copy's own dormant flag, applied by the caller). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a raw database row
function rowToBond(r: Record<string, any>, importedSeniority: Map<string, string>): PublicBond & { flaggedDormant: unknown } {
  const issuer = cleanIssuer(r.issuer);
  const cls = classifyRow(r, issuer);
  return {
    flaggedDormant: r.dormant,
    isin: r.isin,
    name: r.name,
    issuer,
    country: cls.country,
    countrySource: cls.countrySource,
    feedSector: cls.sectorSource === "feed" ? cls.sector : null,
    currency: r.currency,
    coupon: num(r.coupon),
    maturity: isoDay(r.maturity),
    ratingSp: r.rating_sp,
    ratingMoodys: r.rating_moodys,
    ratingFitch: r.rating_fitch,
    ratingResolved: r.rating_resolved,
    lrScore: num(r.lr_score),
    grossYtm: num(r.gross_ytm),
    modifiedDuration: num(r.modified_duration),
    ytmAsOf: r.ytm_as_of ? new Date(r.ytm_as_of).toISOString() : null,
    priceAsOf: r.price_as_of ? new Date(r.price_as_of).toISOString() : null,
    minInvestment: correctedMin(r.isin, r.issuer, r.currency, minInvestmentOf(num(r.min_denomination), num(r.min_lot), r.currency)),
    cleanPrice: num(r.clean_price),
    high52w: num(r.high_52w),
    low52w: num(r.low_52w),
    couponType: couponTypeOf(r.coupon_type, num(r.coupon), r.structure_modelled),
    seniority: typeof r.seniority === "string" && r.seniority.trim() ? r.seniority.trim() : (importedSeniority.get(r.isin) ?? null),
    issueDate: isoDay(r.issue_date),
    callable: typeof r.callable === "boolean" ? r.callable : r.call_date ? true : null, // the copy has no flag yet; a first call date means callable
  };
}

/** Admin only: the bonds of the WHOLE copy with these ISINs, exactly as the site would hold them, with why the site would hide each (null = shown). Bonds not in the copy are simply absent. */
export async function loadBondsByIsin(isins: string[]): Promise<{ bond: PublicBond; why: string | null }[]> {
  const client = db();
  if (!client || !isins.length) return [];
  const rows = await client`select * from public_bonds where upper(trim(isin)) in ${client(isins)}`;
  const importedSeniority = await import("./bondImportTables").then((m) => m.importedSeniorityMap()).catch(() => new Map<string, string>());
  return rows.map((r) => {
    const { flaggedDormant: _, ...bond } = rowToBond(r, importedSeniority);
    return { bond, why: whyHidden(r) };
  });
}

/** Optional price facts the copy may carry (docs/handover/price-integrity.md). */
export function priceMetaOf(r: Record<string, unknown>): PriceMeta {
  return {
    source: typeof r.price_source === "string" && r.price_source.trim() ? r.price_source.trim() : null,
    asOf: r.price_as_of ? new Date(r.price_as_of as string).toISOString() : null,
    stale: typeof r.price_stale === "boolean" ? r.price_stale : null,
    confirmed: typeof r.price_confirmed === "boolean" ? r.price_confirmed : null,
  };
}

function newestQuote(bonds: PublicBond[]): number {
  const t = bonds.map((b) => (b.ytmAsOf ? Date.parse(b.ytmAsOf) : NaN)).filter(Number.isFinite);
  return t.length ? Math.max(...t) : Date.now();
}

/** Bonds left out because their stored price failed the checks (admin only). */
export async function loadPriceFlagged(): Promise<FlaggedBond[]> {
  await loadAllBonds();
  return cache?.priceFlagged ?? [];
}

/** Price audit over the WHOLE copy (every bond, shown or not): counts per currency by problem. Admin only. */
async function priceAuditRaw(): Promise<{ total: number; withPrice: number; bySource: Record<string, number>; perCurrency: Record<string, { total: number; withPrice: number; flagged: number }>; reasons: Record<string, number>; flagged: FlaggedBond[] } | null> {
  const client = db();
  if (!client) return null;
  const rows = await client`select * from public_bonds`;
  const meta = new Map<string, PriceMeta>();
  const bySource: Record<string, number> = {};
  const all: PublicBond[] = rows.map((r) => {
    const m = priceMetaOf(r);
    meta.set(r.isin, m);
    if (num(r.clean_price) != null) bySource[m.source ?? "(no source)"] = (bySource[m.source ?? "(no source)"] ?? 0) + 1;
    return {
      isin: r.isin, name: r.name, issuer: r.issuer, country: r.country, currency: r.currency, coupon: num(r.coupon), maturity: isoDay(r.maturity),
      ratingSp: null, ratingMoodys: null, ratingFitch: null, ratingResolved: null, grossYtm: num(r.gross_ytm), modifiedDuration: num(r.modified_duration),
      ytmAsOf: r.ytm_as_of ? new Date(r.ytm_as_of).toISOString() : null, cleanPrice: num(r.clean_price), couponType: couponTypeOf(r.coupon_type, num(r.coupon), r.structure_modelled),
    };
  });
  const { flagged } = screenPrices(all, meta, newestQuote(all));
  const perCurrency: Record<string, { total: number; withPrice: number; flagged: number }> = {};
  for (const b of all) {
    const c = (perCurrency[b.currency] ??= { total: 0, withPrice: 0, flagged: 0 });
    c.total++;
    if (b.cleanPrice != null) c.withPrice++;
  }
  const reasons: Record<string, number> = {};
  for (const f of flagged) {
    perCurrency[f.currency].flagged++;
    for (const x of f.reasons) reasons[x] = (reasons[x] ?? 0) + 1;
  }
  return { total: all.length, withPrice: all.filter((b) => b.cleanPrice != null).length, bySource, perCurrency, reasons, flagged };
}
export const priceAudit = memo2m(priceAuditRaw);

// A yield whose quote is more than this many calendar days older than the newest one in the copy is stale and left out (the one stale rule, lib/staleRule.ts).
export const STALE_DAYS = PORTFOLIO_SPEC.staleDays;
const STALE_RULE_DAYS = Number(PORTFOLIO_SPEC.staleDays); // a plain integer constant, safe to write into the SQL text

/** Leave out bonds whose yield date is well behind the rest of the copy (a price that stopped updating). */
export function dropStale(bonds: PublicBond[]): PublicBond[] {
  const newest = newestQuoteOf(bonds);
  if (!newest) return bonds;
  return bonds.filter((b) => !priceStale(b.ytmAsOf, newest));
}

const asOfOf = new WeakMap<object, string | null>();
function withAsOf(bonds: PublicBond[], source: "live" | "sample"): BondSource {
  let asOf = asOfOf.get(bonds);
  if (asOf === undefined) {
    asOf = null;
    for (const b of bonds) if (b.ytmAsOf && (asOf === null || b.ytmAsOf > asOf)) asOf = b.ytmAsOf;
    asOfOf.set(bonds, asOf);
  }
  return { bonds, source, asOf };
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function isoDay(v: unknown): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/**
 * Every bond the site can show, all currencies, plus how many of the whole copy were left out
 * (unrated with a current yield, and the rest: no yield, matured, stale or not modelled). For the bond map.
 */
/** The bonds left out as likely risky structures (lib/outliers.ts), for checks and the admin. */
export async function loadOutliers(sd?: number): Promise<Outlier[]> {
  const k = sd ?? (await currentOutlierSd());
  await loadAllBonds(k);
  return outlierCut(k).outliers;
}

export async function loadAllShown(): Promise<BondSource & { unrated: number; total: number }> {
  const all = await loadAllBonds();
  return { ...all, unrated: cache?.unrated ?? 0, total: cache?.total ?? all.bonds.length };
}

import { cleanIssuer } from "./issuer";
export { cleanIssuer };

/**
 * Counts over the whole copy (not only what the site shows), for the admin page. Two separate things, never mixed under one label:
 *  - the YIELD date (ytm_as_of), counted over every bond; `olderThanRule` = older than the one stale rule (lib/staleRule.ts, days against now);
 *  - the PRICE date (price_as_of, the quote's own time), counted over bonds that have a price. A priced bond with no price_as_of is `noPriceDate`:
 *    its price date is unknown and is NEVER taken from the yield date. `price` is null when the copy has no price_as_of column.
 */
export type PriceFreshness = {
  total: number; last24h: number; last48h: number; olderThanRule: number; noDate: number; newest: string | null; oldest: string | null; ruleDays: number;
  price: { withPrice: number; noPriceDate: number; olderThanRule: number; newest: string | null; oldest: string | null } | null;
};

async function bondDataStatsRaw(): Promise<{
  total: number; withYtm: number; withRating: number; ytmLast24h: number; newestYtm: string | null; shownOnSite: number; freshness: PriceFreshness;
} | null> {
  const client = db();
  if (!client) return null;
  const cols = (await client`select column_name from information_schema.columns where table_name = 'public_bonds' and column_name in ('price_as_of', 'clean_price')`).map((c) => String(c.column_name));
  const hasPriceDate = cols.includes("price_as_of") && cols.includes("clean_price");
  const [r] = await client`
    select count(*) total,
           count(gross_ytm) with_ytm,
           count(*) filter (where coalesce(rating_resolved, rating_sp, rating_moodys, rating_fitch) is not null) with_rating,
           count(*) filter (where gross_ytm is not null and ytm_as_of > now() - interval '24 hours') ytm_24h,
           max(ytm_as_of) newest
    from public_bonds`;
  const [f] = await client`
    select count(*) filter (where ytm_as_of > now() - interval '24 hours') h24,
           count(*) filter (where ytm_as_of > now() - interval '48 hours') h48,
           count(*) filter (where ytm_as_of <= now() - ${client.unsafe(`interval '${STALE_RULE_DAYS} days'`)}) old_rule,
           count(*) filter (where ytm_as_of is null) nodate,
           max(ytm_as_of) newest, min(ytm_as_of) oldest
    from public_bonds`;
  const [pr] = hasPriceDate ? await client`
    select count(*) filter (where clean_price is not null) with_price,
           count(*) filter (where clean_price is not null and price_as_of is null) no_price_date,
           count(*) filter (where clean_price is not null and price_as_of <= now() - ${client.unsafe(`interval '${STALE_RULE_DAYS} days'`)}) old_rule,
           max(price_as_of) newest, min(price_as_of) oldest
    from public_bonds` : [null];
  const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
  const shown = await loadAllBonds().then((d) => d.bonds.length).catch(() => 0);
  return {
    total: Number(r.total),
    withYtm: Number(r.with_ytm),
    withRating: Number(r.with_rating),
    ytmLast24h: Number(r.ytm_24h),
    newestYtm: r.newest ? new Date(r.newest).toISOString() : null,
    shownOnSite: shown,
    freshness: {
      total: Number(r.total), last24h: Number(f.h24), last48h: Number(f.h48), olderThanRule: Number(f.old_rule), noDate: Number(f.nodate), newest: iso(f.newest), oldest: iso(f.oldest), ruleDays: STALE_RULE_DAYS,
      price: pr ? { withPrice: Number(pr.with_price), noPriceDate: Number(pr.no_price_date), olderThanRule: Number(pr.old_rule), newest: iso(pr.newest), oldest: iso(pr.oldest) } : null,
    },
  };
}

/** Admin pages that scan the whole copy: one scan at a time, and the answer is kept for 2 minutes, so a crawl or a double click cannot pile up heavy queries (they failed under load in the 29/10/2026 link check). */
function memo2m<T>(fn: () => Promise<T>): () => Promise<T> {
  let at = 0;
  let val: Promise<T> | null = null;
  return () => {
    if (!val || Date.now() - at > 120_000) {
      at = Date.now();
      val = fn().catch((e) => { val = null; throw e; });
    }
    return val;
  };
}
export const bondDataStats = memo2m(bondDataStatsRaw);


/** Which of the optional refresh columns the copy has yet (the LM op model adds them in its own time). */
async function refreshColumns(client: NonNullable<ReturnType<typeof db>>) {
  const cols = (await client`select column_name from information_schema.columns where table_name = 'public_bonds' and column_name in ('price_as_of', 'last_refresh_attempt_at', 'refresh_status', 'refresh_fail_reason')`).map((c) => String(c.column_name));
  const has = (c: string) => cols.includes(c);
  return {
    when: "ytm_as_of", // the YIELD date only: the price date (price_as_of) is a different thing and is reported separately (bondDataStats)
    status: has("refresh_status") ? "refresh_status::text" : "null::text",
    reason: has("refresh_fail_reason") ? "refresh_fail_reason::text" : "null::text",
    attempt: has("last_refresh_attempt_at") ? "last_refresh_attempt_at" : "null::timestamptz",
    hasAttempt: has("last_refresh_attempt_at"), hasStatus: has("refresh_status"), hasReason: has("refresh_fail_reason"),
  };
}

/** Admin: how fresh the quotes are per currency (EUR TARGET2 / USD SIFMA trading days), the last push and the reasons for stale bonds. One grouped query; kept 2 minutes. */
export const priceFreshnessReport = memo2m(async () => {
  const client = db();
  if (!client) return null;
  const c = await refreshColumns(client);
  const grouped = await client`
    select upper(trim(currency)) cur, (d at time zone 'UTC')::date::text as day, st, rs, count(*) n
    from (select currency, ${client.unsafe(c.when)} d, ${client.unsafe(c.status)} st, ${client.unsafe(c.reason)} rs from public_bonds) t
    where upper(trim(currency)) in ('EUR', 'USD')
    group by 1, 2, 3, 4`;
  const agg = await client`
    select upper(trim(currency)) cur, max(d) newest, max(att) push, count(*) filter (where d > now() - interval '24 hours') h24
    from (select currency, ${client.unsafe(c.when)} d, ${client.unsafe(c.attempt)} att from public_bonds) t
    where upper(trim(currency)) in ('EUR', 'USD') group by 1`;
  const pick = (k: "newest" | "push"): Record<Cur, string | null> => {
    const o = { EUR: null, USD: null } as Record<Cur, string | null>;
    for (const r of agg) o[r.cur as Cur] = r[k] ? new Date(r[k] as string).toISOString() : null;
    return o;
  };
  const h24 = { EUR: 0, USD: 0 } as Record<Cur, number>;
  for (const r of agg) h24[r.cur as Cur] = Number(r.h24);
  const rows: FreshRow[] = grouped.map((g) => ({ cur: g.cur as Cur, day: (g.day as string | null) ?? null, status: (g.st as string | null) ?? null, reason: (g.rs as string | null) ?? null, n: Number(g.n) }));
  const now = new Date();
  return { ...summarise(rows, pick("newest"), pick("push"), now, h24), columns: { attempt: c.hasAttempt, status: c.hasStatus, reason: c.hasReason }, generatedAt: now.toISOString(), staleRuleDays: PORTFOLIO_SPEC.staleDays };
});

/**
 * Public pages (/api/data-status, /how-we-calculate): the newest price push, from memory. Read once, then renewed only in the
 * database window (lib/idleWindow.ts), so a visitor never wakes the database for it. Admin pages keep the 2-minute report.
 */
let lastPush: { at: number; v: string | null } | null = null;
let lastPushLoading: Promise<string | null> | null = null;
async function readLastPush(): Promise<string | null> {
  const report = await priceFreshnessReport();
  const times = (report?.rows ?? []).map((r) => r.lastPush).filter((x): x is string => !!x).sort();
  const v = times.length ? times[times.length - 1] : null;
  lastPush = { at: Date.now(), v };
  return v;
}
function reloadLastPush(): Promise<string | null> {
  lastPushLoading ??= readLastPush().finally(() => { lastPushLoading = null; });
  return lastPushLoading;
}
onWindowRefresh(async () => { if (lastPush) await reloadLastPush(); });
export async function publicLastUpdate(): Promise<string | null> {
  if (lastPush && Date.now() - lastPush.at < WINDOW_CACHE_MS) return lastPush.v;
  // A failed read keeps the old value (never a blank on the page because of a hiccup).
  return reloadLastPush().catch(() => lastPush?.v ?? null);
}

/** Admin: the bonds whose price is older than 3 trading days (optionally one currency and one reason), for the expandable table and the CSV. */
export async function notRefreshedBonds(opts: { cur?: Cur; reason?: string; limit?: number } = {}): Promise<NotRefreshedBond[] | null> {
  const client = db();
  if (!client) return null;
  const c = await refreshColumns(client);
  const r = await client`
    select isin, name, issuer, upper(trim(currency)) cur, (d at time zone 'UTC')::date::text as day, st, rs, att::text att
    from (select isin, name, issuer, currency, ${client.unsafe(c.when)} d, ${client.unsafe(c.status)} st, ${client.unsafe(c.reason)} rs, ${client.unsafe(c.attempt)} att from public_bonds) t
    where upper(trim(currency)) in ('EUR', 'USD') ${opts.cur ? client`and upper(trim(currency)) = ${opts.cur}` : client``}
    order by cur, day nulls first, isin`;
  const now = new Date().toISOString().slice(0, 10);
  const out: NotRefreshedBond[] = [];
  for (const b of r) {
    const cur = b.cur as Cur;
    const age = b.day ? tradingDaysBetween(cur, b.day as string, lastTradingDay(cur, now)) : null;
    if (age !== null && age <= 3) continue;
    const reason = plainReason(b.rs as string | null);
    if (opts.reason && reason !== opts.reason) continue;
    out.push({ isin: b.isin as string, name: (b.name as string | null) ?? null, issuer: (b.issuer as string | null) ?? null, currency: cur, priceDate: (b.day as string | null) ?? null, ageTradingDays: age, status: (b.st as string | null) ?? null, reason: reason || NO_REASON, lastAttempt: b.att ? new Date(b.att as string).toISOString() : null });
    if (opts.limit && out.length >= opts.limit) break;
  }
  return out;
}

/** Freshness and shape of the bond copy, for /api/health/data and the daily data watch (the watch runs daily; the copy itself is weekly). Numbers only, no bond details. */
export async function bondDataHealth(now = Date.now()): Promise<DataHealth> {
  const client = db();
  if (!client) {
    const sample = process.env.NODE_ENV !== "production" || process.env.ALLOW_SAMPLE_DATA === "1";
    return judge({ source: sample ? "sample" : null, newest: null, columns: [], rows: sample ? SAMPLE_BONDS.length : 0, duplicateIsins: 0 }, now);
  }
  const cols = await client`select column_name from information_schema.columns where table_name = 'public_bonds'`;
  const [r] = await client`
    select count(*) total, max(ytm_as_of) newest,
           (select count(*) from (select isin from public_bonds group by isin having count(*) > 1) d) dups
    from public_bonds`;
  return judge({
    source: "live",
    newest: r.newest ? new Date(r.newest).toISOString() : null,
    columns: cols.map((c) => String(c.column_name)),
    rows: Number(r.total),
    duplicateIsins: Number(r.dups),
  }, now);
}

export type CopyBond = { isin: string; name: string | null; issuer: string | null; currency: string | null; maturity: string; why: string | null };

/** Why a bond in the copy is not shown on the site (null = it passes the copy-level rules; the outlier cut and stale rule come later). */
export function whyHidden(r: Record<string, unknown>): string | null {
  // Not modelled first: floating, step-up and inflation-linked bonds have no duration because of it, not by accident.
  if (r.structure_modelled === false) return "structure not modelled (floating, step-up, inflation-linked or similar)";
  if (r.gross_ytm == null || r.modified_duration == null) return "no yield or duration in the copy";
  if (r.maturity && new Date(String(r.maturity)) <= new Date()) return "already matured";
  if (dormantReason({ currency: String(r.currency ?? ""), minInvestment: minInvestmentOf(num(r.min_denomination), num(r.min_lot), String(r.currency ?? "")) } as never, r.dormant)) return "dormant (minimum investment above 200,000)";
  if (!hasRealRating({ ratingSp: r.rating_sp, ratingMoodys: r.rating_moodys, ratingFitch: r.rating_fitch, ratingResolved: r.rating_resolved, lrScore: num(r.lr_score) } as never)) return "no rating from S&P, Moody's or Fitch";
  return null;
}

/** Admin only: bonds of the WHOLE copy (no site filters) with one of these ISINs, or maturing within 4 days of one of these days. */
export async function bondsForScenarios(isins: string[], days: string[]): Promise<CopyBond[]> {
  const client = db();
  if (!client) return [];
  const cols = client`isin, name, issuer, currency, maturity, gross_ytm, modified_duration, structure_modelled, dormant, min_denomination, min_lot, rating_sp, rating_moodys, rating_fitch, rating_resolved, lr_score`;
  const parts = await Promise.all([
    client`select ${cols} from public_bonds where upper(trim(isin)) in ${client(isins)}`,
    ...days.map((d) => client`select ${cols} from public_bonds where maturity::date between (${d}::date - 4) and (${d}::date + 4)`),
  ]);
  const seen = new Map<string, CopyBond>();
  for (const r of parts.flat()) {
    const isin = String(r.isin).trim().toUpperCase();
    if (!seen.has(isin)) seen.set(isin, { isin, name: r.name, issuer: r.issuer, currency: r.currency, maturity: isoDay(r.maturity) ?? "", why: whyHidden(r) });
  }
  return [...seen.values()];
}

/** Admin only: what the bond copy holds for these ISINs (to compare an imported spreadsheet with the site's data). */
export async function siteBondsByIsin(isins: string[]): Promise<Record<string, { issuer: string | null; coupon: number | null; maturity: string | null; price: number | null; ytm: number | null; duration: number | null; seniority: string | null; ratingSp: string | null; ratingMoodys: string | null; ratingFitch: string | null; dormant: boolean }>> {
  const client = db();
  if (!client || !isins.length) return {};
  const rows = await client`select * from public_bonds where isin in ${client(isins)}`;
  return Object.fromEntries(rows.map((r) => [r.isin, {
    issuer: r.issuer ?? null,
    coupon: num(r.coupon),
    maturity: isoDay(r.maturity),
    price: num(r.clean_price),
    ytm: num(r.gross_ytm),
    duration: num(r.modified_duration),
    seniority: typeof r.seniority === "string" && r.seniority.trim() ? r.seniority.trim() : null,
    ratingSp: r.rating_sp ?? null,
    ratingMoodys: r.rating_moodys ?? null,
    ratingFitch: r.rating_fitch ?? null,
    dormant: Boolean(dormantReason({ currency: r.currency, minInvestment: correctedMin(r.isin, r.issuer, r.currency, minInvestmentOf(num(r.min_denomination), num(r.min_lot), r.currency)) }, r.dormant)),
  }]));
}

/** Identity of EVERY bond in the copy (shown or not), for the permanent bond codes (lib/bondCodes.ts). Null when the copy is not connected. */
export async function loadBondIdentities(): Promise<{ isin: string; name: string | null; issuer: string | null; currency: string | null; maturity: string | null }[] | null> {
  const client = db();
  if (!client) return null;
  const rows = await client`select isin, name, issuer, currency, maturity from public_bonds`;
  return rows.map((r) => ({ isin: String(r.isin).trim().toUpperCase(), name: r.name ?? null, issuer: r.issuer ?? null, currency: r.currency ? String(r.currency).trim().toUpperCase() : null, maturity: isoDay(r.maturity) }));
}

/** Every live ISIN of the bond copy with its issuer, for the research queue (one cheap read; null when the copy is not connected). */
export async function allBondIsinsForResearch(): Promise<{ isin: string; issuer: string | null }[] | null> {
  const client = db();
  if (!client) return null;
  const rows = await client`select isin, issuer from public_bonds where isin is not null and (maturity is null or maturity > current_date)`;
  return rows.map((r) => ({ isin: String(r.isin), issuer: r.issuer ? String(r.issuer) : null }));
}

/** Every row of the bond copy, raw (no site filters), with the columns the data quality check reads. Null when the copy is not connected. */
export async function rawBondsForQuality(): Promise<Record<string, unknown>[] | null> {
  const client = db();
  if (!client) return null;
  const rows = await client`select isin, name, issuer, currency, coupon, maturity, gross_ytm, modified_duration, ytm_as_of from public_bonds`;
  return rows as unknown as Record<string, unknown>[];
}
