# 10BONDS domain map (ontology) — 31 Dec 2026

Plain-English audit by worker W9. Searched the repository and Livio's Notion: no document called "ontology" or "knowledge graph" exists. What follows is the structure the code and database already have, and where it is weak. Production numbers come from read-only queries of `public_bonds` on 31 Dec 2026 (16,176 bonds; 11,605 USD, 4,533 EUR, 38 other).

## 1. What exists today

| Concept | Where it lives | Identifier / vocabulary | Quality |
|---|---|---|---|
| Bond | `public_bonds` (read-only copy, one row per bond); `app.bond_codes` | ISIN (primary key, validated by `lib/seo/bondPages.ts`); internal code `EUR00001` (`lib/bondCodes.ts`, permanent) | Good |
| Issuer | no table. Name text in `public_bonds.issuer`; groups in code `lib/issuerGroups.ts` (25 Oct 2026 list); key = `issuerKey()` in `lib/ranking.ts` | none (see gap 1) | Weak |
| Issuer LEI / parent | columns `issuer_lei`, `issuer_parent` exist in `public_bonds`; `credit_reference_cases.lei` | LEI (20 characters) | **Empty: 0 of 16,176 bonds have an LEI**; no code reads either column |
| Sector | `lib/sectors.ts` (12 sectors, `sectors-v1`) + issuer-group table; feed columns `issuer_sector`, `industry` | closed list in code | Partly: feed only fills "Government" (1,891 rows), 14,285 empty; "Government" is not on the 12-sector list |
| Country | `lib/classify.ts` (feed → legacy → issuer table → ISIN prefix for governments), `lib/issuerCountries.ts` | English name (ISO code in feed) | Feed uses non-ISO codes (see gaps) |
| Currency | `public_bonds.currency`; `app.bond_code_counters` check `^[A-Z]{3}$` | ISO 4217 | Good: 12 clean codes |
| Seniority | `public_bonds.seniority`; labels in `lib/bondFacts.ts` | 6 spellings in feed | One duplicate spelling |
| Rating | `rating_sp/moodys/fitch/resolved`; scale in `lib/ratings.ts` (notch 1–22, risk 1–10); `app.bond_credit_analysis` | S&P-style scale; 10BONDS score 1–10 (not a rating) | Good; "NV" (33) is not a grade |
| Default probabilities | `app.historical_default_probabilities` | `issuer_category` + `rating_category` + `horizon_years`, with source and URL | Good (documented source) |
| Plans / features | `app.plan_features`, `app.plan_limits` | plan names free/plus/premium/pro | Good |
| Guides / knowledge | `app.seo_guides` (+ authors, reviewers), English guides in code `lib/seo/guidesEn.ts` | slug, translation group, locale | Good; 4 languages (EN, IT, FR, DE) |
| Public web | `app/sitemap.ts`, `/bonds/sitemap.xml` (bond pages, 3,000 per file, lastmod), `app/robots.ts`, `/llms.txt`, hreflang alternates, canonical, JSON-LD (WebSite, Organization, BreadcrumbList, FinancialProduct, Article, FAQPage, Dataset, ItemList, WebApplication) | schema.org | Strong |
| Links between pages | bond page → same issuer / similar bonds; guides → guides and comparison pages; hub pages | none stored (built from data at render time) | Good for bonds; no stored graph |

Note: Livio's brief mentions `guide_keyword_links`. No such table exists; the register has `seo_keywords` and `seo_guides` only.

## 2. Gaps (in order of importance)

1. **No issuer entity.** An issuer is a name string. The same issuer appears under different spellings (11 groups in production, e.g. `VINCI`/`Vinci`, `NRW Bank`/`NRW.BANK`, `Banque Fédérative … (BFCM)`/`[BFCM]`). 2,907 names collapse to 2,896 keys. The grouping list lives in code, not the database, and is dated 25 Oct 2026. `issuer_lei` and `issuer_parent` exist but are never filled or read.
2. **Sector is mostly empty in the feed** (14,285 of 16,176) and the feed word "Government" does not match the site's "Government & agencies", so `classify.ts` ignores it. Sector therefore depends on the code table.
3. **Country feed is untidy.** `issuer_country` uses `UK` (ISO is `GB`) for 12 bonds and `FX` (not a country) for 307. `country` has `Turkiye` (official: Türkiye) and is empty for 15,644 rows.
4. **Seniority has two spellings** of one value: `Senior Non-Preferred` (237) and `Senior non-preferred` (3). 2,138 bonds have no seniority.
5. **Rating column carries `NV`** (33 bonds, "not valued") next to grades.
6. **Currency is clean, but 72% of bonds are USD** while the site's default view is EUR. This is a scope fact, not a defect.
7. **No stored link graph.** Links are computed. That is fine, but nothing checked them; this PR adds a test for the English guides.
8. Duplicated concept: sector appears three times (`issuer_sector`, `industry`, code table); country twice (`country`, `issuer_country`) plus a code table.

## 3. Scores (0–10)

| Dimension | Score | Why |
|---|---|---|
| Bond identity (ISIN, internal code) | 9 | ISIN everywhere, permanent code, URLs contain the ISIN |
| Issuer entity | 3 | No table, no LEI, name-string grouping in code |
| Controlled vocabularies | 6 | Currency, rating scale, sectors good; seniority/country spellings loose; free text in feed |
| Sector / country coverage | 5 | Code tables fill most gaps; feed does not |
| Relationships between concepts | 6 | Bond→issuer→group→sector works at run time; nothing stored or checkable in the database |
| Public structured data (JSON-LD) | 8 | Rich and truthful; no LEI because none exists |
| Sitemaps / hreflang / canonical | 8 | Complete for bonds and guides with lastmod; several static pages carry no lastmod (no truthful date) |
| llms.txt / robots | 8 | Public pages only; one neutral data line added in this PR |
| Internal link graph | 7 | Rendered links good; now a test for English guides; no test for IT/FR/DE guides (they live in the database) |
| **Overall** | **6.7** | Strong on the public web, weak on the issuer entity |

## 4. Done in this PR (no new table)

- `lib/vocab.ts` + tests: one helper for issuer, sector, country, currency, seniority and grade labels. **Not wired into ranking or classification**: doing so would change how bonds are grouped and classified (for example 1,891 "Government" bonds would gain a sector), which Livio should decide. It is used by the report script.
- `lib/seo/jsonLd.ts` + tests: the bond page's structured data now comes from one builder that can only receive public terms. A separate `WebPage` block carries the language, the site and the data date (`dateModified`), because those are not properties of a `FinancialProduct`. A test proves no rating, price, yield, 52-week range or 10BONDS score is published.
- English guide Article data now carries `dateModified`; English guides now have `lastmod` in the sitemap.
- `llms.txt`: one neutral line (each bond page address contains the ISIN; pages show the data date). No legal wording added.
- `lib/seo/linkGraph.test.ts`: no broken internal links, no orphan English guide.
- `scripts/vocab-report.ts`: read-only vocabulary report (runs only with a read-only `DATABASE_URL`).

Not touched: legal wording pages, release files, workflows, `CLAUDE.md`, `docs/livio-asks.md`. No statement about regulatory status was added.

## 5. Questions for Livio (TABLE-GATE; nothing is built)

Each is yes/no. Technical justification is the session's.

**Q1. May we add an `issuers` table?** *What it holds:* one row per issuer: display name, LEI when known, parent issuer, sector, country, and the group the issuer belongs to. *Closest existing table:* none. `public_bonds` is a read-only copy owned by another app and repeats the issuer per bond; `credit_reference_cases` has an LEI but only for a few reference cases; the group list is code, not data. A category column cannot hold it because an issuer has its own attributes. *Links to:* bonds by ISIN (through a link column on the bond-code table or a link table), and to itself for the parent. *SCHEMA-CHECKLIST:* a) same kind of data, one table — pass; b) no optional-link columns — pass; c) parent, sector and country would have real links to the closed lists in Q2 — pass; d) no stored copy of a feed field unless marked as a snapshot — pass if the LEI/sector come only from here; e) free text only for the name — pass; f) planned use is the issuer pages and grouping — recorded in the register; g) name `issuers` (plural noun) — pass.

**Q2. May we add closed lists `sector_list` and `country_list`?** *Holds:* the 12 sectors (plus "Unclassified") and ISO countries with their English names. *Closest table:* none; today they live in code (`lib/sectors.ts`, `Intl.DisplayNames`). A category column on another table would repeat the problem. *Links to:* `issuers` (Q1). *Checklist:* pass (c, e, g: ends in `_list`). Only useful if Q1 is yes.

**Q3. May the seniority feed column get a list `seniority_list`?** Small closed list (6 values) so the two spellings cannot return. Cheaper alternative with no table: keep normalising in code (`lib/vocab.ts`). Recommendation: **no table**, use the code helper.

Recommendation: answer Q1 yes (it unlocks LEI, parent grouping and a real issuer page), Q2 yes only together with Q1, Q3 no.

## 6. Other recommendations that need no table

- Ask the data job (`lm-op-model`) to fill `issuer_lei`, `issuer_parent`, and write `Government & agencies`, `GB` and `Türkiye`; remove `FX` and `NV`. This is a change in another app: Livio's decision.
- Then wire `lib/vocab.ts` into `lib/classify.ts` (a separate, reviewed release because it changes classification).
- Add the IT/FR/DE guide link check as a database-backed script later; the guides are not in the repository.
