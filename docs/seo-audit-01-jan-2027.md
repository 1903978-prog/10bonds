# SEO / GEO / structured-data audit, live site, 01 Jan 2027

Scope: anonymous read-only GETs of https://10bonds.com (about 200 requests in total, at most 2 per second). Sample: 40 URLs covering every page type in `sitemap.xml`, plus the three bond sitemap shards, robots.txt, llms.txt, 404/redirect probes and 60 random internal links. Legal pages (terms, legal-notice, privacy) are RED: reported only, not changed.

## Score (SEO/GEO correctness, 0-10)

| | Score | Evidence |
|---|---|---|
| Before | 7.0 | 40/40 sampled pages 200, single canonical each, one h1 each, valid JSON-LD; but llms.txt points every link to the wrong host, Twitter tags wrong on 39/40 pages, duplicate breadcrumb on bond pages, stale sitemap dates |
| After this PR | 8.0 (projected, NOT verified live until a release) | Fixes below; measured only by unit guards, not on production |

## Table of the 40 sampled URLs

Columns: status, canonical equals URL, title length, description length, h1 count, JSON-LD types found, notes.

| # | Path | Status | Canonical | Title | Desc | h1 | JSON-LD | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | `/` | 200 | = | 36 | 136 | 1 | Organization, WebSite | ok |
| 2 | `/it` | 200 | = | 53 | 180 | 1 | WebSite, Organization | desc>160 |
| 3 | `/fr` | 200 | = | 54 | 191 | 1 | WebSite, Organization | desc>160 |
| 4 | `/de` | 200 | = | 40 | 166 | 1 | WebSite, Organization | desc>160 |
| 5 | `/knowledge/government-vs-corporate-bonds` | 200 | = | 45 | 129 | 1 | BreadcrumbList, Article | ok |
| 6 | `/knowledge/yield-to-maturity` | 200 | = | 40 | 135 | 1 | BreadcrumbList, Article | ok |
| 7 | `/knowledge/government-bonds-or-bond-etfs` | 200 | = | 45 | 113 | 1 | BreadcrumbList, Article | ok |
| 8 | `/knowledge/i-bonds` | 200 | = | 55 | 153 | 1 | BreadcrumbList, Article, FAQPage | ok |
| 9 | `/knowledge/government-bond-yield-curves` | 200 | = | 57 | 152 | 1 | BreadcrumbList, Dataset | ok |
| 10 | `/knowledge/bond-market-today` | 200 | = | 53 | 141 | 1 | BreadcrumbList | ok |
| 11 | `/knowledge` | 200 | = | 61 | 145 | 1 | CollectionPage | ok |
| 12 | `/knowledge/bonds/french-oat` | 200 | = | 42 | 120 | 1 | BreadcrumbList, ItemList | ok |
| 13 | `/knowledge/bonds/highest-returning-investment-grade-bonds` | 200 | = | 55 | 135 | 1 | BreadcrumbList, ItemList | ok |
| 14 | `/it/guide/prezzo-secco-tel-quel-rateo` | 200 | = | 46 | 153 | 1 | BreadcrumbList, Article, FAQPage | ok |
| 15 | `/fr/guides/obligations-ou-etf-obligataires` | 200 | = | 55 | 143 | 1 | BreadcrumbList, Article, FAQPage | ok |
| 16 | `/de/ratgeber/anleihe-rendite-nach-steuern` | 200 | = | 45 | 156 | 1 | BreadcrumbList, Article, FAQPage | ok |
| 17 | `/it/broker-obbligazioni/ibkr` | 200 | = | 67 | 100 | 1 | BreadcrumbList | title>65 |
| 18 | `/de/anleihen-broker/ibkr` | 200 | = | 74 | 90 | 1 | BreadcrumbList | title>65 |
| 19 | `/de/anleihen-broker/flatex` | 200 | = | 61 | 77 | 1 | BreadcrumbList | ok |
| 20 | `/de/rechner/zinskurve-staatsanleihen` | 200 | = | 48 | 174 | 1 | BreadcrumbList, Dataset | desc>160 |
| 21 | `/fr/calculateurs/carte-obligations-echeance-risque` | 200 | = | 75 | 166 | 1 | BreadcrumbList | title>65; desc>160 |
| 22 | `/pricing` | 200 | = | 15 | 136 | 1 | - | no JSON-LD (legal/static page) |
| 23 | `/terms` | 200 | = | 42 | 135 | 1 | - | no JSON-LD (legal/static page) |
| 24 | `/selection-methodology` | 200 | = | 31 | 190 | 1 | - | desc>160; no JSON-LD (legal/static page) |
| 25 | `/legal-notice` | 200 | = | 22 | 141 | 1 | - | no JSON-LD (legal/static page) |
| 26 | `/ranking-methodology` | 200 | = | 29 | 131 | 1 | - | no JSON-LD (legal/static page) |
| 27 | `/bonds/EU000A1Z6TV6` | 200 | = | 52 | 162 | 1 | BreadcrumbList, FinancialProduct, WebPage | desc>160 |
| 28 | `/it/obbligazioni/PTEDP6OM0007` | 200 | = | 53 | 162 | 1 | BreadcrumbList, FinancialProduct, WebPage | desc>160 |
| 29 | `/bonds/US29670GAH56` | 200 | = | 49 | 159 | 1 | BreadcrumbList, FinancialProduct, WebPage | ok |
| 30 | `/de/anleihen/US29444UBR68` | 200 | = | 55 | 164 | 1 | BreadcrumbList, FinancialProduct, WebPage | desc>160 |
| 31 | `/de/anleihen/US26138EAY59` | 200 | = | 58 | 167 | 1 | BreadcrumbList, FinancialProduct, WebPage | desc>160 |
| 32 | `/it/obbligazioni/titoli-di-stato-francesi` | 200 | = | 42 | 125 | 1 | BreadcrumbList, ItemList | ok |
| 33 | `/it/obbligazioni/scadenza-2027` | 200 | = | 50 | 132 | 1 | BreadcrumbList, ItemList | ok |
| 34 | `/fr/obligations/btp-italiens` | 200 | = | 38 | 139 | 1 | BreadcrumbList, ItemList | ok |
| 35 | `/fr/obligations/oat` | 200 | = | 41 | 111 | 1 | BreadcrumbList, ItemList | ok |
| 36 | `/fr/guides/calculateur-rendement-obligation` | 200 | = | 46 | 152 | 1 | BreadcrumbList, Article, FAQPage | ok |
| 37 | `/it/calcolatori/curva-rendimenti-titoli-di-stato` | 200 | = | 60 | 161 | 1 | BreadcrumbList, Dataset | desc>160 |
| 38 | `/fr/courtiers-obligations` | 200 | = | 73 | 236 | 1 | BreadcrumbList, ItemList, FAQPage | title>65; desc>160 |
| 39 | `/knowledge/bonds/euro-high-yield-bonds` | 200 | = | 49 | 126 | 1 | BreadcrumbList, ItemList | ok |
| 40 | `/knowledge/uk-gilts` | 200 | = | 46 | 138 | 1 | BreadcrumbList, Article, FAQPage | ok |

## What is correct (measured live)

- 40/40 sampled URLs: HTTP 200, exactly one h1, canonical equals the URL, hreflang alternates present (en, it-IT, fr-FR, de-DE, x-default) on bond pages.
- JSON-LD parses on every page; required properties present for Article, FAQPage, BreadcrumbList, FinancialProduct, Dataset, ItemList, Organization, WebSite. No invalid JSON.
- Titles and descriptions: no duplicates inside the sample. A few are long (broker pages 67-75 characters title, `/fr/courtiers-obligations` description 236 characters): they will be cut in results, not an error.
- Redirects: `http://` and `www.` go to `https://10bonds.com/` in one hop; `10bonds.fly.dev` redirects in one hop; a trailing slash and a lower-case ISIN redirect with 308 to the clean address; `?utm_source=` keeps the clean canonical.
- Unknown ISINs and unknown pages return a real 404 (not a soft 404); `/bonds/<isin>` variants share one canonical, so no duplicate-content problem.
- robots.txt: blocks `/admin`, `/api/`, `/redeem`, `/account`, lists both sitemaps; AI crawlers (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot) are allowed.
- Sitemaps: `/sitemap.xml` 255 URLs, bond shards 12,000 + 12,000 + 5,320 = 29,320 bond URLs, all with hreflang. Bond lastmod = 22 Dec 2026, which equals the data date in `/api/count` (`lastUpdate` 22 Dec 2026) and the "Data as of 22 Dec 2026" stamp on the pages: truthful.
- 60 random internal links from the sample: all 200.
- Human dates use `22 Dec 2026` style.

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | High | `/llms.txt`: all 63 links point to `https://10bonds.fly.dev/...` (redirect) instead of `https://10bonds.com`. Cause: the route is prerendered at build, when `SITE_URL` is not set. AI assistants get a redirecting host. | FIXED in this PR (`dynamic = "force-dynamic"`), verify after release |
| 2 | Medium | Twitter/X tags: `twitter:title` and `twitter:description` were the fixed home text on 39/40 pages (og tags were correct). Shared links showed the wrong text. | FIXED (root layout no longer fixes them; Next.js copies each page's Open Graph text) |
| 3 | Medium | Bond page (English) breadcrumb: crumb 2 "Bonds" points to `/`, the same address as crumb 1 "Home". Invalid-looking BreadcrumbList. | FIXED (points to `/knowledge/bonds`, the comparison hub) |
| 4 | Medium | Home page shows a bond table stamped `28 Oct 2026` while the data is dated 22 Dec 2026 (and the slider snapshot published 28 Dec 2026). A stale date on the most important page. Cause not found in the repository (no fixed date in code); possibly a cached or stored snapshot. | NOT FIXED, cause UNVERIFIED |
| 5 | Medium | "Bond data is updated every Monday" (llms.txt, home, pages) but the newest data is 22 Dec 2026, a Tuesday; Monday 28 Dec 2026 produced no newer data date (10 days old on 01 Jan 2027). | Report only (data pipeline, not SEO code) |
| 6 | Low | `sitemap.xml` static pages have a lastmod from 24-29 Oct 2026 (guides: their own review dates) and 75 of 255 entries carry none (home, legal pages). Dates that exist are truthful; none is invented. | Accepted |
| 7 | Low | No `og:url` on any page (optional; canonical is present). `og:type` is `website` on Articles. | Report only (20 page files) |
| 8 | Low | No `@id` anywhere in JSON-LD (`lib/seo/jsonLd.ts` defines none); Organization is repeated inline inside WebSite. Valid, but entities cannot be cross-referenced. The "ids consistent with PR 627" check therefore has nothing to compare. | Report only |
| 9 | Low | `/llms-full.txt`, `/ai.txt`: 404. Not referenced anywhere, so no broken link. | Accepted |
| 10 | Info | Legal pages (`/terms`, `/legal-notice`, `/ranking-methodology`, `/selection-methodology`) have no JSON-LD; titles are short (15-42 characters). RED area. | Report only |
| 11 | Info | Dates on IT/FR/DE pages use `22 Dec 2026` (English month), which matches the current rule; the open question in CLAUDE.md about localized month names is unchanged. | Info |
| 12 | Info | llms.txt states "thousands of euro bonds" (no exact count); the sitemap lists 29,320 bond URLs, each in 4 languages. The example in the brief ("2,124 ranked bonds") does not appear on the live site, so no count mismatch was found. | Checked |

## Not verified

- The fixes are not live; they need the normal release (Livio's GO).
- Finding 4's cause.
- Google Rich Results validation (no access); properties checked by hand against schema.org.
- Only the bond shard 1 was sampled for bond pages (5 bonds in 3 languages); the other 29,000 pages were not crawled.
