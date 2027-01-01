# Multi-language consistency audit (EN, IT, FR, DE), 01 Jan 2027

Scope: page families under `/`, `/knowledge`, `/it`, `/fr`, `/de`, guide content in `lib/seo/guides*.ts`, hreflang/canonical in page metadata and in `app/sitemap.ts`, JSON-LD, broker pages. Method: local production build (`next build` + `next start`, no database), a crawl of the local `/sitemap.xml` (111 URLs, all HTTP 200), static analysis of guide seeds, and a unit test (`lib/seo/i18nAudit.test.ts`). Repeat with `npx vite-node -c vitest.config.ts scripts/i18n-audit.ts`. The live site was not read.

Not verified: the local build has no database, so the 46 seeded guide pages and the guide rows stored in the database were analysed from source only, not crawled as rendered pages. Published guide edits made in the admin are not in the source.

## Counts before / after (this PR)

| Check | Before | After |
|---|---|---|
| Sitemap hreflang set differs from the page's own `<link rel="alternate">` set (111 URLs) | 81 | 20 (all are single-language self-links, which carry no information; see note) |
| Non-reciprocal hreflang pairs, local crawl | 0 | 0 |
| Page missing its own address in hreflang | 0 | 0 |
| Canonical not equal to own address | 0 | 0 |
| English guides (23) with no hreflang in the sitemap | 23 | 0 |
| IT/FR/DE guides with an English twin but no `en` / `x-default` in the sitemap (by code; guides come from the database, not crawled) | all | 0 (test-enforced) |
| Hub, calculator, curve, insights, map, Bund pages (EN and IT/FR/DE) whose sitemap set lacked `x-default` or `en` | 24 | 0 |
| Broker pages whose sitemap set differed from the page (section x-default, methodology and shared profiles) | 33 | 20 (self-only, see note) |
| JSON-LD `inLanguage` written as `it` on Bund and bond pages, `it-IT` elsewhere | 2 families | 0 (all use the `lang` tag: `en`, `it-IT`, `fr-FR`, `de-DE`) |
| English `aria-label` on IT/FR/DE pages fixed (breadcrumb on bond pages, currency switch on the bond map) | 2 | 0 |
| Word-list keys missing between IT, FR, DE (`T` in `lib/seo/locales.ts`) | 0 | 0 |
| Guide titles/descriptions outside length window or duplicated inside one language (46 seeds) | 0 | 0 |
| English sentences found inside IT/FR/DE guide bodies | 0 | 0 |
| Broken internal links in guide bodies, related slugs missing | 0 | 0 |
| Guide links pointing to another language | 0 | 0 |
| `<html lang>` / `<div lang>` correct on all 111 crawled pages | yes | yes |

Note on the 20 remaining differences: they are brokers listed in one market only (page emits a self-only hreflang) and `/knowledge/bonds` (English only). The sitemap deliberately omits a lone self-reference.

## What was changed (non-RED files, with tests)

1. `lib/seo/alternatesFor.ts` (new): one function decides a guide's hreflang set; the page and the sitemap both use it, so they cannot drift again. `app/sitemap.ts`, `app/[lang]/[section]/[slug]/page.tsx`, `app/knowledge/[slug]/page.tsx` now call it.
2. `app/sitemap.ts`: English and IT/FR/DE versions of the hub, calculator, curve, insights, bond map and Bund pages now use the same alternates as the pages (adds `x-default`); English guides now list their language versions.
3. `lib/brokers/seo.ts`: sitemap broker entries carry `x-default` on the section page and language links for methodology and shared profiles, as the pages do.
4. `lib/seo/locales.ts` `ldLanguage()`; used by `BondIsinPage` and `BundCurveSection` for `inLanguage`.
5. `components/seo/BondIsinPage.tsx` breadcrumb label from `T[l].breadcrumb`; `components/seo/BondMapGrid.tsx` currency switch label in IT/FR/DE.
6. `lib/seo/i18nAudit.ts`, `lib/seo/i18nAudit.test.ts`, `scripts/i18n-audit.ts`: the checks themselves (10 tests).

No legal wording (terms, privacy, disclaimer), workflow, release script, policy or secret was touched. Class: AMBER (sitemap and metadata code, unlisted paths). No new tables.

## Findings not fixed (need content or an owner decision)

- **Localised month names (OPEN for Livio, not converted).** Fixed guide text: 9 dates in seed guides (`it/obbligazioni-2026-come-confrontare` "19 ottobre 2026", `fr/obligations-2026-comment-comparer`, `de/anleihen-2026-vergleichen` "19. Oktober 2026", `fr/oat-obligations-etat` 4 dates, `fr/calcul-rendement-obligation`, `fr/obligations-ou-etf-obligataires`). Code: broker pages (`components/brokers/format.ts`, `Intl.DateTimeFormat(c.locale, { month: "long" })`) and the promo text month lists (`lib/promo.ts`). All other dates go through `formatDate` (English, "03 Nov 2026").
- **Translation gaps (15 of 27 guide groups).** Missing English: `buy-oat`, `bonds-vs-deposit`, `yield-calculator`. Missing FR/DE/EN: `btp-yield`. The other 11 groups are English-only US/UK topics with no IT/FR/DE version (Treasuries, gilts, I bonds, and so on): probably intended, confirm.
- **English bond comparison pages (`/knowledge/bonds/...`) have no hreflang to the IT/FR/DE comparison pages** although the same comparison ids exist in all four languages. Linking them needs a slug map per id; not done here.
- **Section hubs (guides, bonds, tools, method, team) have no English twin and no x-default** (45 crawled pages carry hreflang without x-default). Valid, but an x-default would need a choice of fallback language.
- **Broker section and methodology pages link to all three markets even when a market is not yet published** (points at a noindex page). Needs the published state in `sectionMetadata` / `methodologyMetadata`.
- **Meta descriptions outside 70 to 165 characters (15 pages):** `/it` 180, `/fr` 196, `/de` 166, `/fr/courtiers-obligations` 256, `/de/anleihen-broker` 236, `/selection-methodology` 190, the three map and curve pages in FR/DE/IT (166 to 186), `/about` 34, `/it/redazione` 52, `/fr/redaction` 54, `/de/redaktion` 59. Some are the owner's own landing text; left as is.
- **English strings in the shared shell on IT/FR/DE pages**, e.g. `aria-label="Tutorial"`, `"10BONDS home"`. Not counted or fixed (outside `lib/seo` and `components/seo`).
- **Number format:** every page uses `toLocaleString` with its own language (`it-IT`, `fr-FR`, `de-DE`, `en-GB`), so decimals and thousands follow the language. No point-decimal percentages found in IT/FR/DE guide text (0 of 46). Percent is written without a space in all four languages (FR typographic rule wants a space; left as is).
- **Language switcher keeping the equivalent page:** not exercised here (needs the browser and database); the hreflang sets above are what it is built from.

## Score of the multilingual layer (0 to 10)

Before 6.0, after 7.0. Capped at 7 because the rendered guide pages and the live site were not measured. Evidence for the rise: hreflang in sitemap and pages now identical by construction and test-enforced, `x-default` present wherever an English page exists, consistent `inLanguage`. What keeps it from more: the 15 translation-group gaps, the open date-format question, no English-comparison linking, 15 meta descriptions outside the window.
