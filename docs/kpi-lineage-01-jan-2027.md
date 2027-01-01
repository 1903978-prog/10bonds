# KPI lineage: semantics and ontology audit, 01 Jan 2027 (worker W13)

Class: GREEN (docs only). Nothing was implemented, merged, deployed or written to any database.
Builds on (not repeated): `docs/ontology-31-dec-2026.md` (PR 627), `docs/requirements-register-31-dec-2026.md` (PR 624), `docs/schema-review-31-dec-2026.md` (PR 623), `docs/data-freshness-31-dec-2026.md` (PR 625), all read on branch `claude/bundle-31dec` (PR 635); plus `docs/FORMULA_AUDIT.md`, `docs/schema-map.md`, `docs/fk-register.md`.
Code read is `origin/main` at 2e804ec. PRs 623 to 627 and the bundle are NOT on main, so where they change a definition (the stale rule) this document says so.

## 0. What was and was not verified

| Item | Status |
|---|---|
| Definitions, functions, file:line, every place shown | Read from code on `main` (section 2). |
| Formula comparison site vs BES | RUN locally with the repo's own functions on the repo's default-rate table (section 4, C1). |
| **Recompute of 10 production bonds against the live `public_bonds` rows** | **NOT RUN.** This session has no read-only `DATABASE_URL`, and the named tool `mcp__Neon__run_sql` is not loaded. The only SQL tool present belongs to a different MCP server that this job did not authorise, so it was not used. Nothing from production is quoted below except figures already measured by W5/W9/W10 on 31 Dec 2026 (marked "per W5/W9"). |
| Production FK count, orphan rows | UNVERIFIED (see `docs/fk-register.md`: last measured 08 Nov 2026). |
| lm-op-model internals (who writes `gross_ytm`, `lr_score`) | Not visible from this repo. Marked "other repo". |

To finish the recompute: give a session a read-only `DATABASE_URL`, then run, for 10 ISINs, `rowToBond` (`lib/bonds.ts:134`) → `bondNotch`, `bondRisk`, `lossAdjustedYield`, `pdOf`, `spreadBp`, and `economics` (`lib/bes/calc.ts:99`) and compare with the page/API value.

## 1. Source tables and who writes them

| Table / source | Writer | Reader in this repo |
|---|---|---|
| `public.public_bonds` (about 80 columns, 16,176 rows on 31 Dec per W5) | **lm-op-model** export (`server/publicBondExport.ts`, other repo). This repo never writes it. Not written since 22 Dec 2026 per W5. | `lib/bonds.ts` `reload()` via read-only login `tenbonds_reader`, columns `SITE_COLUMNS` (`lib/bonds.ts:134` region). |
| `app.*` (about 83 tables) | this app (login `tenbonds_app`) | `lib/accounts.ts` and per-feature stores |
| `app.historical_default_probabilities` | person/admin (documented sources) | documented; the running code reads the constant table `lib/seo/defaultRates.ts`, not this table (see C8) |
| `app.bond_credit_analysis` (effective grade) | Lenovo credit worker + admin | `lib/creditAnalysisDb.ts` → `creditGrade` on the bond |
| Bund curve (official) | Deutsche Bundesbank BBSIS import into `app.*` by this app | `lib/bundCurve/store.ts` |
| Fed/Treasury curve | US Fed import | `lib/usTreasury/store.ts` |

## 2. KPI definitions

Unit key: % = percent (5.0 means 5 %); bp = basis points; "y" = years.

| # | KPI | Definition (one sentence) | Computed at | Authoritative source | Unit / convention | Shown in | Same everywhere? |
|---|---|---|---|---|---|---|---|
| 1 | Yield to maturity / gross yield (`grossYtm`) | The yield to maturity before any cost or tax, as published in the bond copy. | Not computed here: `rowToBond` copies `gross_ytm` (`lib/bonds.ts:134`). Formula check: `docs/FORMULA_AUDIT.md` #1 (solver test on 20 fixture bonds, live data not compared). | `public_bonds.gross_ytm`, written by lm-op-model | % per year; day count is lm-op-model's (ACT/ACT or 30/360 per its own rule, not stated in this repo) | Finder, bond cards, bond pages, emails, admin | One source. Day count undocumented here (gap G1). |
| 2 | Price | The latest clean price per 100 face. | `rowToBond` (`clean_price`) | `public_bonds.clean_price`, `price_source`, `price_as_of` (lm-op-model) | Clean, % of face, bond's own currency | Bond page (`priceDate`, `priceDateKind` in `lib/bondCard.ts:69`), admin | Yes. Date is `price_as_of` only when present, else the yield date, labelled "yield" (`priceDateKind`). Per W5, 80 % of priced bonds have no `price_as_of`. |
| 3 | Coupon | Annual coupon rate of the bond. | `rowToBond` | `public_bonds.coupon` | % of face per year | Bond page, tables | Yes |
| 4 | Accrued interest | Not shown or computed anywhere on the site. | none found | n/a | n/a | n/a | n/a (yield and price are "clean/dirty" per the feed only) |
| 5 | Rating (agency grade) | The S&P/Moody's/Fitch grade strings held in the copy. Agency grades are never shown to the public; only admin sees them. | `rowToBond` | `rating_sp`, `rating_moodys`, `rating_fitch`, `rating_resolved` | text | Admin only (`lib/ratings.ts` header comment) | Yes |
| 6 | 10BONDS score (`lrScore`) | A 0 to 100 score (higher = safer) from the 10BONDS rating. | `rowToBond` (`lr_score`) | `public_bonds.lr_score` (other repo) | 0 to 100 | Admin label `ratingSourceLabel` (`lib/ratings.ts`) | One source |
| 7 | Risk score (1 to 10, "rating" shown to users) | 1 is lowest risk, 10 highest; from the 10BONDS score if present (`riskOfLr`, `lib/ratings.ts:35`), else the WORST of S&P, Moody's and Fitch, moved down by debt rank. | `bondNotch` (`lib/ratings.ts:48`) → `riskOfNotch` → `bondRisk` (`RISK_BY_NOTCH`, `lib/ratings.ts:71`) | `lr_score` or the three agency columns | integer 1 to 10; D and unrated = none, never shown | Every page and list | Three tables must agree: `RISK_BY_NOTCH` (ratings.ts:71), `MAX_NOTCH_BY_RISK` (limits.ts:46), `NOTCH_OF_LR_RISK` (ratings.ts:41). I checked by hand that they round-trip (all ten levels), and `maxNotchOfRisk` (ratings.ts:101) derives the same as limits.ts. They are three hand-kept arrays, not one (C9). |
| 8 | Notch | Position on the S&P-style scale, AAA = 0 to D = 21. | `notchOf`, `bondNotch` | as above | integer | internal; admin | One scale. 10BONDS-score bonds get the MIDDLE notch of the band (`NOTCH_OF_LR_RISK`), agency bonds their real notch. Two bonds with the same risk score can therefore have different notches and so different default chances. |
| 9 | Default probability (PD, "chance of default") | Chance in % that the bond defaults before it matures, read from the 10BONDS average default table for its notch at its remaining life. | `pdOf` (`lib/tiers.ts:71`) → `bondLossChance` → `cumulativeDefault` (`lib/expectedLoss.ts:22`) | constant `DEFAULT_RATES` (`lib/seo/defaultRates.ts`; years 1,3,5,7,10,15); sovereign table `lib/sovereign.ts`. Not the database table (C8). | % cumulative to maturity; straight line between table years (engine v1) or hazard space (v2) | Results rows (`pd`), bond page, shortlist, admin | Site = linear on cumulative, BES = linear on survival, engine v2 = hazard: three interpolations (C5). Equal at table years. |
| 10 | Loss given default (LGD) | The share lost if the bond defaults: 60 % senior, 75 % senior non-preferred, 90 % subordinated. | `lgdOf` (`lib/seniority.ts:10` `LGD_BY_RANK`) | seniority text from the copy (or admin import) | fraction | everywhere a loss is shown | Yes, except the BES benchmark loss which hard-codes 0.6 (`lib/bes/calc.ts` benchmark line) and `LOSS_GIVEN_DEFAULT` used as default argument. |
| 11 | Expected loss (per year) | PD divided by the number of years times LGD. | `expectedLoss` (`lib/expectedLoss.ts:40`) | as 9, 10 | % per year | indirectly via loss-adjusted yield | See C1, C2. |
| 12 | Loss-adjusted yield ("after losses", `score`, `lossAdj`) | Gross yield minus the yearly expected loss. | `lossAdjustedYield` (`lib/expectedLoss.ts:46`), called with `modifiedDuration` as the years | as 1, 9, 10 | % per year | ranking score (`lib/ranking.ts`), why-table, bond card `afterLoss`, alternatives, frontier | Same function everywhere, but the horizon is DURATION, while PD in the same row uses LIFE (C2). |
| 13 | Expected loss of a list ("lifeLoss") | Average over the bonds of (PD to maturity × LGD), in % of the money invested. | `listLifeLoss` (`lib/expectedLoss.ts:65`) | as above | % of money over the bonds' life (NOT per year) | results summary, shortlist, frontier | Labelled life loss; clash with per-year loss on the same card (C2). |
| 14 | Chance of at least one default in a list | 1 minus the product of each bond's survival, treating bonds as independent. | `listLossChance` (`lib/expectedLoss.ts:56`) | as 9 | % | finder | One function. |
| 15 | Spread (Bund/Treasury) | Bond yield minus the government curve yield, in whole bp. | `spreadBp` (`lib/bundSpread.ts:7`) | curve: Bunds in the copy (`lib/riskPremium/benchmark.ts`) or the official Bundesbank curve (`lib/bundCurve`) or the Fed curve (USD) | bp, integer | admin Spread column; bond card `spreadBp`; BES | Maturity used differs by screen (C3); curve source differs by screen (C4). |
| 16 | Risk Pay (admin) | Spread in bp divided by expected loss in bp per year; "net" is the difference. | `riskPay` (`lib/riskPay.ts:14`) | as 15 and 9 | × ratio, net in bp | `components/Spread.tsx` RiskPayCell, shortlist compare, risk premium admin | Spread at duration, loss at life (C3). |
| 17 | Risk premium / extra yield | Bond yield minus the maturity-matched AAA Bund (admin). | `lib/riskPremium/*` | copy + Bunds | bp or % | `components/RiskPremiumAdmin.tsx` | Not audited in detail; uses `yearsToMaturity` (life). |
| 18 | Net spread (BES) | Gross spread minus the extra annual credit loss over the benchmark's own loss, floored at zero. | `economics` (`lib/bes/calc.ts:99`, net at `calc.ts:144`) | as above; benchmark curves built from the copy (`benchmarkCurves`) or fixed tables (`lib/bes/benchmarkTables.ts`) | bp per year | bond card `netSpreadBp`, portfolio tiles (`lib/netSpread/metrics.ts`), admin BES | Annual loss uses the compound formula (C1). |
| 19 | BES score | The bond's percentile rank (0 to 100) of net spread among peers of the same currency, risk class, maturity band, issuer type and rank, needing at least 20 peers. | `calculateBes` (`lib/bes/calc.ts:164`), `percentileRank` (`lib/bes/math.ts:68`), `MIN_PEERS = 20` (`math.ts:77`) | as 18 | 0 to 100, one decimal; status valid / limited / unavailable | bond card, admin, portfolio tile | Separate from "efficiency" (next). |
| 20 | Efficiency (bond card) | The bond's rating 0 to 100: the share of same-currency bonds within ±20 % duration that it beats on loss-adjusted yield. | `cardOf` (`lib/bondCard.ts`, `near`, `score`) | as 12 | 0 to 100 integer | bond card, alternatives | A second 0-to-100 "score" with a different definition from BES (C7). |
| 21 | Duration | Modified duration of the bond. | `rowToBond` (`modified_duration`) | lm-op-model | years | slider, rows, ranking window | One source. Compared with **life** (years to maturity) in the same tables (C2). |
| 22 | Years to maturity / life | Days from the bond's yield date (else today) to maturity ÷ 365.25; falls back to duration if unknown. | `lifeYears` (`lib/lifeYears.ts:5`), `yearsToMaturity` (`lib/riskPremium/benchmark.ts:14`) | `maturity`, `ytm_as_of` | years, calendar | PD, Risk Pay, BES | Measured from the yield date, not today: a 20-day-old copy understates life by 20 days. Consistent everywhere `lifeYears` is used. |
| 23 | Ranking position | Place in the top 10 by loss-adjusted yield, after choosing the list that meets the target yield and duration with least default chance. | `rankBonds` (`lib/ranking.ts`), sorted by `score`, then yield, then ISIN | as 12 | integer 1 to 10 | finder results | Three list engines exist (`ranking.ts`, `exactFrontier.ts`/`coherentFrontier.ts`, `netSpread/solve.ts` for stored bands); the 30-band table uses the net-spread objective, the legacy slider uses loss-adjusted yield (C10). |
| 24 | "Best bond" table | For each duration step and risk level, the highest-yield bonds, one per issuer. Stored in `app.best_bonds`. | `computeGrid`/`bestTable` (`lib/bestTable.ts`), signature `v15:` | copy | rows per cell | one-bond chart, slider limits | Ranked by YIELD, not by loss-adjusted yield (header says "highest yield"). Sibling screens rank by loss-adjusted yield. |
| 25 | Counts: "ranked bonds" (for example 2,124) | Bonds that survive all site rules: has yield and duration, not matured, modelled structure, not dormant, not stale, price passes checks, real rating, not an outlier; then EUR only for the default view. | `reload` (`lib/bonds.ts` region 134), `dropStale` (`bonds.ts:282`), `outlierCut`, `applyFilter` | derived, never stored | count | home, admin | Derived from data, no constant in code. 2,124 is a 11 Nov EUR figure per W5; the real number moves with freshness (see C6). |
| 26 | Count "16,176 bonds" | All rows of `public_bonds`. | `select count(*)` in `reload` | `public_bonds` | count | admin | Note it includes unrated, matured-excluded and stale rows; visitors never see most of them. Three "totals" exist: all rows, rows passing the SQL filter, rows shown. |
| 27 | Plan limits / search quota | Free users get N counted searches per Rome day (default 10, admin-editable); paid plans unlimited if the feature matrix says so. | `limitFor` (`lib/searchQuota.ts:38`), `SEARCH_LIMITS` (`lib/limits.ts:56`), `decideSearch`, `loadFreeLimits` (`lib/searchLimits.ts`) | `app.plan_limits` (`free_daily`), `app.plan_features`, `app.search_usage` | count per Rome calendar day; a 15-minute session does not count again | search page counter, admin | Wording conflict: the schema register and map call it "weekly" (C11). Plan "pro" is not in `SEARCH_LIMITS`; it is mapped to premium on read (`lib/accounts.ts:408`). |
| 28 | Plan | What a user gets now: premium while a trial runs or for admin/pro, else the stored plan. | `lib/accounts.ts:408` | `app.users.plan` (check: free/plus/premium/pro, plan text) | text | everywhere | Stored `pro` shows as `premium` in the app object but `pro` keeps its own price (8,900 cents) and page; two meanings of "pro" (C12). |
| 29 | Plan prices | Monthly cents: Plus 900, Premium 1,900, Pro 8,900; yearly = 12 months less 20 %. | `lib/plans.ts:6` | constants in code; Stripe holds the real prices | euro cents, VAT included | pricing pages, checkout | Code and Stripe are two copies; not compared here (UNVERIFIED). |
| 30 | Revenue / plan numbers on admin | No revenue sum is computed in the repo. The admin shows counts of paying users (`subscription_status` in active/trialing/past_due, owner e-mails excluded) and the funnel. | `funnelDaily` (`lib/accounts.ts:1061` region) | `app.users`, `app.events` | counts | admin funnel | No euro revenue KPI exists; any revenue number seen is from Stripe's own dashboard. "New paying" uses `first_paid_at`. |
| 31 | Credit-research publication state | Whether a stored credit analysis is applied: a bond's effective grade rides on the bond (`creditGrade`), and exclusion reasons feed the filters. | `lib/creditAnalysisDb.ts`, `lib/creditOverlay.ts` | `app.bond_credit_analysis` (+ `_history`), jobs/runs tables | grade text | admin, solver minimum grade | `creditGrade` is applied on the bond but `bondNotch` does not read it (it reads only lrScore and agency grades); it acts as a separate filter (C13). |
| 32 | Data-freshness dates | Newest `ytm_as_of` (yield date) and `price_as_of` (price date) in the copy. | `tableFingerprint`, `withAsOf` (`lib/bonds.ts`), `lib/dataHealth.ts` | copy | ISO date; shown `dd Mon yyyy` | yellow note, health endpoint | Five stale rules (C6). |
| 33 | Stale flags | A bond or price is stale when its date is behind the newest. | see C6 | copy | see C6 | see C6 | No (C6). |
| 34 | E-mail send counts | Weekly e-mail recipients = users with `newsletter_opt_in` and verified e-mail; sends per week by status. | `lib/weeklySend.ts:70` | `app.users`, `app.weekly_email_sends` (FK to users), `app.email_log` (masked address, no FK) | count | admin weekly e-mail page | Two logs: `weekly_email_sends` (has a link to users) and `email_log` (address text). A count from one will not match the other. |

## 3. Entities: where identity lives and how relations are held

"Operational" = enforced by the database (foreign key, check, unique) or by a test that fails. "Documented" = written in a doc. "Code-only" = implemented in code with no database or test enforcement.

| Entity | Identity lives in | Relations | Status |
|---|---|---|---|
| Bond | ISIN: `public_bonds.isin` (one row per ISIN, 0 duplicates per W5); `app.bond_codes(isin, bond_code)` | Every `app.*` table keeps `isin` as text with NO foreign key (the bond table is in another schema owned by another app) | ISIN shape is validated in code (`lib/isinCheck.ts`); link is **convention**, not a key. Operational only for the check digit in code. |
| Bond code (EUR00001) | `app.bond_codes`, currency check `^[A-Z]{3}$` | child of `bond_code_counters` | Operational (DB check); one-way to ISIN by convention |
| Issuer | **No entity.** Name text `public_bonds.issuer`; key `issuerKey` (`lib/ranking.ts:170`), groups in code `lib/issuerGroups.ts` | none | Code-only. `issuer_lei`, `issuer_parent` empty (W9). Every "one bond per issuer" rule depends on this string key. |
| Rating agency | Three columns `rating_sp/moodys/fitch` | none | Code-only (scale arrays in `lib/ratings.ts`) |
| Notch | integer position in `SP_SCALE` | maps to risk score via three arrays | Code-only; tests touch the mapping (`lib/ratings.test.ts`, `lib/auditRatings.test.ts`); whether they compare all three arrays was not checked |
| Sector | `lib/sectors.ts` (12 sectors, `sectors-v1`) + feed `issuer_sector`/`industry` | none | Code-only; feed mostly empty (W9) |
| Country | `lib/classify.ts`, feed `country`/`issuer_country` | none | Code-only |
| Currency | `public_bonds.currency` | check only on `bond_code_counters` | Partly DB |
| Seniority | text in the copy; rank function `rankOfText` | none | Code-only (regex) |
| User | `app.users.id` | real FKs from `pro_access`, `consents`, `search_usage`, `discount_codes`, `trial_codes`, `user_exclusions`, `weekly_email_sends`, `events` | Operational (FKs, `lib/dbLinks.ts` list, `lib/schemaGuard.test.ts`) |
| Plan | text column `users.plan` with a check (free, plus, premium, pro) | `plan_features` (list of plan names as text), `plan_limits` (key/value), `PAID_PLANS` in code | Check is DB; link to `plan_features` is **text convention**, and the check list, `PAID_PLANS` and `SEARCH_LIMITS` are three separate lists (`SEARCH_LIMITS` has no pro). |
| Subscription | **No table.** Columns on `users` (`stripe_customer_id`, `stripe_subscription_id`, `subscription_status`, `premium_until`, `first_paid_at`) | Stripe is the master | Code-only; one subscription per user by design |
| Portfolio / shortlist | `app.shortlists(isins text[])`, `best_bonds`, stored band lists | ISINs in arrays | Arrays cannot hold a foreign key; documented in `docs/fk-register.md` as a known limit |
| Credit-research job / analysis | `credit_research_jobs`, `_runs`, `_workers`, `bond_credit_analysis` (+ `_history`) | jobs↔runs↔workers linked | Operational for job/run/worker/history (FKs listed in `lib/dbLinks.ts`); analysis to bond by ISIN text |
| E-mail | `app.email_log` (address masked, text), `weekly_email_sends` | sends link to users; the log does not | Mixed |
| Consent | `app.consents` | FK to users; visitor id by convention | Operational for users; visitors by convention |

Measured state of links (last measured by Secval on 08 Nov 2026): 32 validated foreign keys, about 45 required; `lib/dbLinks.ts` now lists 13 link definitions that were proposed in PR 497. Whether they are live in production is UNVERIFIED. `lib/schemaGuard.test.ts` keeps an allowlist of reference columns without a key and fails if it grows without an owner-approved decision.

## 4. Definition conflicts (same name, different rule)

Ranked by how much a visitor or decision is affected.

**C1. "Annual expected loss" has two formulas.** Site, Risk Pay and ranking: cumulative default chance ÷ years × LGD (`lib/expectedLoss.ts:40`, `lib/riskPay.ts:14`). BES and net spread: compound equivalent `1 − (1 − cum)^(1/years)` × LGD × 10,000 (`lib/bes/math.ts:34`, `calc.ts` annual loss). I ran both on the repo's default table (same cumulative PD, LGD 60 %):

| Notch (S&P grade) | Years | Site loss bp/yr | BES loss bp/yr | BES minus site |
|---|---|---|---|---|
| 5 (A) | 5 | 5.76 | 5.77 | +0.2 % |
| 8 (BBB) | 10 | 20.40 | 20.72 | +1.6 % |
| 12 (BB-) | 7 | 96.0 | 100.96 | +5.2 % |
| 15 (B-) | 10 | 179.4 | 209.41 | +16.7 % |
| 17 (CCC) | 4 | 633.75 | 769.55 | +21.4 % |

For investment grade the gap is under 2 %, for high-yield it reaches 17 to 21 %. The same bond can show a different "expected loss" on the bond card (`afterLoss`, site formula) and in its net spread (BES formula). Script: `scripts/_tmp_cmp.ts` (temporary, not committed); inputs and outputs are in the table.

**C2. Horizon: duration vs years to maturity.** `lossAdjustedYield(ytm, notch, modifiedDuration, …)` is called with DURATION at 9 sites (ranking.ts, tiers.ts:112, bondCard.ts score, whyList, alternatives, singleBond, frontiers, riskBandsBuild, bondPages). PD, `listLifeLoss`, Risk Pay loss and BES use LIFE (`lifeYears`). A 10-year bond with duration 8 is charged the default chance at 8 years per year in the headline score but at 10 years in the "chance of default" next to it. The bond card shows both `expectedLoss` (duration-based, `lib/bondCard.ts:69` region: yield minus score) and `defaultChance` (life-based). They cannot be reconciled by a reader.

**C3. Spread at duration vs at maturity.** Comment and label say "Bund of the same duration" and most admin tables pass `years={r.duration}` (`components/Finder.tsx:1108`, `ShortlistAdmin.tsx:169`, `SingleBond.tsx:295`, `lib/shortlistCompare.ts` `spreadBp(bund, ytm, modifiedDuration)`), while the bond card passes life (`lib/bondCard.ts:69` `spreadBp(curve.points, b.grossYtm, life)`) and Price Drops passes `yearsLeft(maturity)` (`components/PriceDrops.tsx:147`). For a 10-year bond with duration 8.3 the benchmark is read at 8.3 in one place and 10 in another. Risk Pay then divides a duration-based spread by a life-based loss (`shortlistCompare.ts`, `Spread.tsx:31`).

**C4. Three "Bund curves".** (a) Bunds inside the copy (`lib/riskPremium/benchmark.ts`), (b) the official Bundesbank ZAR curve (`lib/bundCurve/store.ts`), used by the bond card as the first choice and by `/api/admin/bund-curve` for the Spread column, (c) BES builds its own curves from the copy per currency (`lib/bes/calc.ts` `benchmarkCurves`) or fixed tables. Same bond, three benchmark yields. The card labels the kind (`benchmark: "bund" | "treasury"`), the admin column does not say which of (a) or (b) it used.

**C5. Three interpolations of the default table:** linear on cumulative (`lib/linearCumulative.ts`, default engine "v1_linear", `lib/enginePolicy.ts:14`), linear on survival (`lib/bes/math.ts:7`), hazard space (`lib/lossModel.ts:31`, engine "v2_hazard"). Identical at the published years 1, 3, 5, 7, 10, 15, different between them (small, within 1 to 2 % of the value).

**C6. Stale rules (main):** (1) site, BES, net-spread candidates, price checks: more than **5 trading days** (Mon to Fri) behind the newest yield (`lib/portfolioSpec.ts:31`, `lib/bonds.ts:282`); (2) alarm: more than **8 calendar days** (`lib/dataHealth.ts:6`); (3) price quote stale: more than **7 calendar days** (`lib/priceIntegrity.ts:10`); (4) admin price freshness "older than **3 trading days**" (`lib/bonds.ts:445`); (5) SEO/GEO check "data updated in the last **2 days**" (`lib/seo/geo.ts:126`). Trading vs calendar, 2 to 8 days, for one concept. **On the bundle branch PR 635 a single `lib/staleRule.ts` (8 calendar days) replaces 1, 2, 3 and 4 (per W5); item 5 and the wording at `lib/bonds.ts:445` should be checked after that merge.** "Daily" vs "weekly": main still says "once a day" at `lib/bonds.ts` (CACHE comment) and README, while the decision is Monday weekly.

**C7. Two 0-to-100 scores.** BES (percentile of net spread among peers, `lib/bes/calc.ts`) and bond-card "efficiency" (percentile of loss-adjusted yield among similar-duration bonds, `lib/bondCard.ts`) and the 10BONDS score (`lrScore`, 0 to 100, higher = safer). A reader meets "rating 0-100" and "BES" side by side.

**C8. Default rates: table vs constant.** `app.historical_default_probabilities` (with source URLs) is described as the documented source, but all site maths read the constant `DEFAULT_RATES` in code (`lib/seo/defaultRates.ts`). If someone edits the table in the database, nothing changes on the site.

**C9. Risk score mapping in three arrays** (ratings.ts `RISK_BY_NOTCH` 71, `NOTCH_OF_LR_RISK` 41, limits.ts `MAX_NOTCH_BY_RISK` 46). They agree today (checked by hand); nothing derives one from the other, so a future edit to one breaks silently unless a test catches it.

**C10. "Best" means different things.** Best-bonds table: highest yield per issuer (`lib/bestTable.ts`). Finder top 10: highest loss-adjusted yield with the target constraints (`lib/ranking.ts`). 30-band stored lists: net-spread objective (`lib/netSpread/solve.ts`). Bond card alternatives: same risk score, higher yield, sorted by loss-adjusted yield.

**C11. Search allowance: daily vs weekly.** Code: daily, reset at Rome midnight, with a 15-minute session (`lib/searchQuota.ts`, `lib/limits.ts:56`). Schema register (`lib/schemaRegister.ts:33`) and `docs/schema-map.md`: "weekly free-search allowance (kept 30 days)". `lib/accounts.ts:955` also says "weekly search counts". The privacy page says "the weekly allowance" (`app/privacy/page.tsx:76`). If the privacy text is wrong, that is a legal-wording item (RED).

**C12. Two meanings of "pro".** `users.plan = 'pro'` is a paid plan at 89 euro with its own pages, but `lib/accounts.ts:408` maps it to `premium` for features, and `SEARCH_LIMITS` has no pro entry (`limitFor` for pro falls to `SEARCH_LIMITS[user.plan]`, where the plan is already "premium").

**C13. Credit grade not in the notch.** A stored credit analysis sets `creditGrade` on the bond (`lib/bonds.ts` reload) but `bondNotch` ignores it; it is applied only as a minimum-grade filter. The shown risk score and the credit-analysis grade can therefore disagree for the same bond.

**C14. Unrated handling.** `UNRATED_NOTCH = 10` (`lib/ranking.ts:13`, "unrated bonds are treated as just below investment grade") is used as a fallback in many calls (`bondNotch(b) ?? UNRATED_NOTCH`), but unrated bonds are removed before ranking (`hasRealRating` in `reload`). The fallback cannot fire on live data; the comment says the opposite of the owner rule (24 Oct 2026: unrated never shown).

**C15. Unit mix.** Yields and PD in % (5.0), BES cumulative PD as a fraction (0 to 1, `cumulativePd` returns fractions) and `annualPd` fraction; losses in bp. Conversions are in place and correct in the checked paths, but the same word "PD" is % in `pdOf` and a fraction in `BesRow.cumulativePd`.

**C16. Currencies and rating scope.** The default site view is EUR only (`DEFAULT_FILTER`, `lib/bondFilter.ts:9`), BES benchmarks exist for EUR, USD and GBP only, Bond Card spread for EUR and USD only (`benchmarkFor`), net-spread lists per currency. 72 % of bonds are USD (W9). "Bonds" counts therefore mean different populations on different pages (rated-only vs all in `total`; EUR vs all in the banner).

**C17. Date formats.** Rule is `03 Nov 2026`. `lib/bes/calc.ts` and other JSON/ISO use is machine format and fine; the IT/FR/DE pages still use localised months (open question already recorded in `CLAUDE.md`).

## 5. Scores (0 to 10; unmeasured capped at 7)

| Dimension | Score | Evidence | What blocks 9.5 |
|---|---|---|---|
| **SEMANTICS** (definitions consistent and traceable) | **5.5** | For: one function per KPI in most cases (`lossAdjustedYield`, `riskPay`, `bondRisk`); FORMULA_AUDIT shows tests on the core maths; definitions are recorded in code comments with owner dates; risk mapping round-trips. Against: 17 conflicts above, of which C1 (annual loss 0 to 21 % apart), C2 (duration vs life), C3 (spread maturity), C6 (five stale rules) change numbers users or the admin read; default table in DB is decorative (C8). Capped because the recompute on live rows was NOT RUN (cap 7), and because no single written glossary ties each KPI to its function; this document is the first. | Fix C1, C2, C3, C6 (bundle), C11; one derived risk table (C9); run the 10-bond live recompute; publish a glossary test that fails when a definition changes. |
| **ONTOLOGY** (entities and relations explicit and enforced) | **4.5** | For: user tree is enforced by foreign keys and a guarded allowlist (`lib/schemaGuard.test.ts`, `lib/dbLinks.ts`); bond code is permanent with a DB check; schema map and register exist. Against: no issuer entity (W9: 3/10); no subscription entity; plan is a text column with three separate lists; every link from `app` to a bond is an ISIN string with no key, and arrays (`shortlists.isins`, `bond_codes[]`) cannot carry one; sector, country, seniority, rating agency exist only as code constants; production FK state last measured 08 Nov 2026 (UNVERIFIED). | Issuer entity (TABLE-GATE question below), a plan list or single plan source, FK or a checked link for ISIN, vocabularies in the database, a fresh production FK and orphan read. |

## 6. Proposed fixes (nothing changed in this PR)

Class per `docs/delegation/policy.json`: RED beats AMBER beats GREEN. "Effort" is one session unless stated. The small fixes are proposals, not changes.

| # | Fix | Class | Exact change | Effort |
|---|---|---|---|---|
| 1 | One definition of annual expected loss (C1) | AMBER (changes displayed bp, BES scores, stored band lists, so it bumps `SPEC_VERSION`) | Choose one. Recommended: the compound form (`1 − (1 − cum)^(1/years)`) everywhere, because it is the exact constant-rate equivalent; change `lib/expectedLoss.ts:40` and `lib/riskPay.ts:14`, update methodology text (4 languages, so check legal wording CI), rebuild stored lists. Owner decision first: it moves the public loss-adjusted yield for high-yield bonds by up to a fifth of the loss. | 1 session + review |
| 2 | One horizon for PD and loss-adjusted yield (C2) | AMBER | Pass `lifeYears(b)` (not `modifiedDuration`) to `lossAdjustedYield` at the 9 call sites, or document duration as the horizon and pass it to `pdOf` too. Recommended life, as PD already is. Changes ranking order. | 1 session + review |
| 3 | One maturity for spread (C3) | GREEN for admin-only columns (the Spread and Risk Pay columns are admin), AMBER if the bond card (public) changes | Use `lifeYears(b)` in every `<Spread years=…>` call and in `shortlistCompare.ts`; fix the label from "same duration" to "same remaining maturity". | small |
| 4 | Merge PR 635 (single stale rule, 8 days) then align `lib/bonds.ts:445` (3 days), `lib/priceIntegrity.ts:10` (7 days) and `lib/seo/geo.ts:126` (2 days), and the "daily" comments (C6) | AMBER (changes which bonds are shown) | Read `STALE_DAYS` from `lib/staleRule.ts` in the three remaining places. | small |
| 5 | Fix "weekly" vs "daily" search allowance wording (C11) | GREEN for `lib/schemaRegister.ts` and the generated map; **RED for `app/privacy/page.tsx:76`** (legal wording) | Register: "daily free-search allowance (Rome midnight, kept 30 days)". Privacy page: ask Livio whether "weekly" is intended. | tiny / RED card |
| 6 | One source of the risk-score mapping (C9) | GREEN | Derive `MAX_NOTCH_BY_RISK` and `maxNotchOfRisk` from `RISK_BY_NOTCH`, and `NOTCH_OF_LR_RISK` from the same table, with the existing tests kept. | small |
| 7 | Read default rates from one place (C8) | AMBER | Either make the database table the only source (loaded once, cached) or mark the table as a copy and add a test that the two match. | 1 session |
| 8 | Name the benchmark on every spread (C4) | GREEN | Show "official Bund curve, date" or "Bunds in the copy" in the Spread tooltip; use one curve for bond card and admin column (`benchmarkFor`). | small |
| 9 | Live recompute of 10 bonds (this audit's missing step) | GREEN | Run the script in section 0 with a read-only `DATABASE_URL` and paste the mismatches. | tiny, needs the read-only login |
| 10 | Glossary test: one `docs/glossary.md` row per KPI in section 2, plus a test that each listed function exists and the units table matches | GREEN | Generated table from section 2; a vitest that greps function names. | 1 session |
| 11 | Clean dead fallback and comment (C14) | GREEN | Update the comment at `lib/ranking.ts:13`; keep the fallback but assert in a test that live bonds never reach it. | tiny |
| 12 | Resolve "pro" (C12) | AMBER (plan logic) | Add `pro` to `SEARCH_LIMITS` or document that it maps to premium and keep one plan list (`PAID_PLANS`) that the check constraint and `plan_features` read. | small |

## 7. Questions for Livio (TABLE-GATE; nothing is built)

**Q1. May we add an `issuers` table** (one row per issuer: display name, group, parent, sector, country, LEI when known; bonds link to it by ISIN)? This is the same question as Q1 in `docs/ontology-31-dec-2026.md`; the answer unlocks a real "one bond per issuer" rule that today depends on a name string. *Closest table:* none (`public_bonds` is another app's copy; `credit_reference_cases` has an LEI only for reference cases). SCHEMA-CHECKLIST a to g pass as argued there. Yes or no.

**Q2. Which annual-loss definition should the site use** (fix 1)? "Compound" is exact and raises the loss of high-yield bonds by up to 21 %; "simple average" keeps today's public numbers. Recommendation: compound, released together with a methodology-text update. This is a decision about what visitors see, not a table.

No other new table is proposed. Subscription, plan list and sector/country lists are not recommended as tables now; fix 12 and the vocabulary work in PR 627 cover them without new tables.

## 8. Links

Repository: https://github.com/1903978-prog/10bonds (PR list: https://github.com/1903978-prog/10bonds/pulls). Bundle branch: https://github.com/1903978-prog/10bonds/tree/claude/bundle-31dec.

## 9. Recompute of 10 production rows (added 01 Jan 2027, rows supplied by the coordinator)

**Source of the rows:** a read-only query run by the coordinator session on `public.public_bonds` on 01 Jan 2027 (EUR, rated, yield and duration present, 10 rows picked by `md5(isin)`). I did not query production myself; these 10 rows are the only production data I used, and I cannot re-check them. Rows are in the table below (stored values).
**What I ran:** the repo's own functions on those rows in a temporary local script (not committed): `yieldFromCleanPrice` (`lib/bondPrice.ts`, the site's price check), `bondNotch`, `bondRisk`, `pdOf`, `lgdOf`, `lossAdjustedYield`, `lifeYears`, `priceStale`, `screenPrices`, and BES's `cumulativePd`/`annualEquivalentPd`/`annualLossBp`. As a cross-check I also wrote an independent ICMA yield and modified-duration solver (annual coupon; semi-annual where the row says `coupon_frequency` 2), settled on each row's `ytm_as_of` date.
**Assumptions that limit the result:** `price_as_of` is empty for 8 of 10 rows, so the date of the stored price is unknown; I settled on the row's own `ytm_as_of` (and, for the site's rule, on the newest yield date of the whole copy, 22 Dec 2026 01:34 UTC, per W5). The Bund curve was not supplied, so the spread could not be recomputed directly (see item 3).

| ISIN | Stored yield % | Yield from stored price at own date % | Diff bp | Stored duration | Recomputed duration | Stored rating (S&P / Moody's / Fitch → resolved) | App grade (risk) | Yield date |
|---|---|---|---|---|---|---|---|---|
| DE000A3514E6 | 3.7677 | 3.722 | −4.6 | 1.6156 | 1.647 | A- / – / – → A- | A- (3) | 10 Dec |
| BE0000358672 | 4.9500 | 4.948 | −0.2 | 15.8411 | 15.842 | AA- / A1 / A+ → A+ | A+ (3) | 21 Dec |
| XS3499990649 | 3.8410 | 3.788 | −5.3 | 2.5283 | 2.542 | A+ / AA1 / – → A+ | A+ (3) | 17 Dec |
| IT0005365165 | 3.3150 | 3.234 | −8.1 | 2.4411 | 2.476 | BBB+ / BAA2 / BBB+ → BBB | BBB (5) | 17 Dec |
| FR0013534500 | 4.2301 | 4.212 | −1.8 | 3.5318 | 3.548 | BBB / – / – → BBB | BBB (5) | 16 Dec |
| XS2842095833 | 3.1585 | 3.307 | **+14.8** | 0.5094 | 0.679 | BBB+ / BAA1 / A- → BBB+ | BBB+ (4) | **19 Oct** |
| XS2291340433 | 3.9398 | 3.797 | **−14.3** | 1.0461 | 1.080 | BBB / – / – → BBB | BBB (5) | 10 Dec |
| BE0002951326 | 3.9906 | 3.846 | **−14.5** | 4.3824 | 4.372 | A / – / – → A | A (3) | 21 Oct |
| PTOTELOE0028 | 3.0532 | 3.040 | −1.3 | 3.6795 | 3.696 | A+ / A3 / A+ → A- | A- (3) | 16 Dec |
| IT0005611741 | 4.7974 | 4.740 | −5.7 | 15.3644 | 15.530 | BBB+ / BAA2 / BBB+ → BBB | BBB (5) | 16 Dec |

### Findings

1. **Yield vs stored price.** 3 of 10 rows agree within 2 bp, 4 more within 9 bp, and 3 differ by about 14 to 15 bp. Two of the three large gaps are rows whose yield date is 19 to 21 Oct or 10 Dec; the cause of each is not provable from the data supplied. None reaches the site's tolerance (1 percentage point, `YIELD_TOLERANCE`, `lib/priceIntegrity.ts`), so `screenPrices` flags none of the 10. This is a definition limit, not an app bug: the stored yield and the stored price do not carry one common date (`price_as_of` is empty), so a 5 to 15 bp gap cannot be attributed. **XS2842095833 is the clearest case:** its stored yield equals the yield from its price at the copy's NEWEST date (3.158 % vs stored 3.1585 %, 0.05 bp), but its `ytm_as_of` says 19 Oct 2026. The yield was apparently recomputed at the export date while the date column stayed at 19 Oct. If so, this bond is dropped as stale although its yield is current, and `ytm_as_of` understates freshness. Proof needs lm-op-model's export logic (other repo); I mark it as a strong indication, not a fact.
2. **Duration.** 8 of 10 agree within 0.035 years. Two differ: XS2842095833 (stored 0.509, 0.679 at its 19 Oct date; it matches a 22 Dec settlement, the same indication as item 1) and IT0005611741 (stored 15.364, recomputed 15.530 with semi-annual coupons, +1.1 %). The app does not recompute duration: it uses the stored `modified_duration` as is (`lib/bonds.ts` `rowToBond`).
3. **Spread.** `spread_bund_bp` and `coupon_frequency` are NOT read anywhere in this repository (grep over lib, app, components, scripts, docs: no hit). The app always computes its own spread (`lib/bundSpread.ts:7`) from a Bund curve. I could not recompute it without the curve, but the stored column implies one: benchmark = yield − spread/100 gives a smooth, rising curve in MATURITY: 0.70 y → 2.74 %, 1.13 y → 2.98 %, 1.75 y → 3.18 %, 2.62 to 2.74 y → 3.28 %, 3.75 to 3.84 y → 3.31 %, 5.13 y → 3.39 %, 27.5 to 27.8 y → 3.85 %. So **lm-op-model's stored spread is read at years to maturity**. That agrees with the bond card (`lib/bondCard.ts:69`) and not with the admin tables that read the Bund curve at duration (conflict C3 now has a second witness). Two bonds with different duration and the same maturity would get the same stored spread and different admin spreads.
4. **Rating rule (answer to "lowest vs median vs stored credit grade").** `rating_resolved` is the **worst (lowest) of the three agency grades** in all 10 rows. The app ignores `rating_resolved` on purpose (`lib/ratings.ts:48`, owner 24 Oct 2026) and applies its own rule: the 10BONDS score (`lr_score`) if present, else the **worst agency notch**, moved one notch down for senior non-preferred bonds (`NOTCH_DOWN_BY_RANK`). For these 10 rows the app's grade equals the stored resolved rating in every case, so the two rules agree; they will differ for senior non-preferred and subordinated bonds (resolved has no rank adjustment) and for any bond with an `lr_score` (none of the 10 has one supplied). The stored credit-analysis grade (`creditGrade`) is **not** in `bondNotch`: it acts only as the minimum-grade filter in the solvers (conflict C13); I cannot show it for these 10 because `app.bond_credit_analysis` was not queried. Moody's upper-case spellings `AA1`, `BAA1`, `BAA2` are read correctly (`notchOf` lower-cases before matching); examples: `AA1` → notch 1, `BAA2` → notch 8.
5. **Default chance and loss.** Risk scores: 3, 3, 3, 5, 5, 4, 5, 3, 3, 5. Default chance to maturity (`pdOf`): 0.15 % (DE 1.75 y), 3.3 % (BE 27.5 y), 0.15, 0.56, 0.93, 0.07, 0.18, 0.5, 0.41, **9.82 %** (IT 27.8 y, BBB). For the two 27-year bonds the chance is a straight-line continuation beyond the 15-year table (`lib/linearCumulative.ts`, `years × last value ÷ 15`); the site does not mark it as extrapolated, BES marks such bonds "limited". Site and BES annual loss agree within 0.1 bp on all eight bonds under 15 years (5.1 to 14.9 bp), so the C1 gap of section 4 (high-yield and long) does not show on this sample, which holds only A to BBB bonds.
6. **Loss-adjusted yield.** Duration vs life as horizon (C2) changes the result by 0.000 to 0.005 percentage points on these 10 (for example FR0013534500: 4.086 with duration, 4.081 with life). The duration-vs-life conflict is real in the code but immaterial on this short A/BBB sample; it grows with long, low-rated bonds.
7. **Ranking eligibility (stale rule).** Against the copy's newest yield date of 22 Dec 2026:

| ISIN | Yield date | Trading days behind | Calendar days behind | Main (more than 5 trading days) | PR 635 (more than 8 calendar days) |
|---|---|---|---|---|---|
| DE000A3514E6 | 10 Dec | 8 | 11 | dropped | dropped |
| BE0000358672 | 21 Dec | 1 | 0 | kept | kept |
| XS3499990649 | 17 Dec | 3 | 4 | kept | kept |
| IT0005365165 | 17 Dec | 3 | 4 | kept | kept |
| FR0013534500 | 16 Dec | 4 | 5 | kept | kept |
| XS2842095833 | 19 Oct | 46 | 64 | dropped | dropped |
| XS2291340433 | 10 Dec | 8 | 11 | dropped | dropped |
| BE0002951326 | 21 Oct | 44 | 62 | dropped | dropped |
| PTOTELOE0028 | 16 Dec | 4 | 5 | kept | kept |
| IT0005611741 | 16 Dec | 4 | 5 | kept | kept |

   The two rules give the same answer on all 10 rows. They differ only for a yield date 6 to 8 calendar days behind that is 6 or more trading days behind (for example a Monday date against a following Tuesday). Four of the 10 (40 %) are out under both rules, so the "half-fresh copy" finding of W5 shows again: a typical 10-bond draw loses 4 bonds. The price checks (`screenPrices`) flag none of the 10 (no `price_as_of`, so the price-age test cannot run). Other eligibility gates (dormant, outlier) were not run on these rows (no issuer groups or full-copy peers supplied).
8. **Site check that ignores coupon frequency.** `cleanPriceFromYield`/`yieldFromCleanPrice` (`lib/bondPrice.ts`) assume one coupon a year and ACT/365 for every bond; the copy's `coupon_frequency` (2 for both IT rows) is never read. For the two BTPs the annual assumption moves the recomputed yield by under 1 bp here (3.234 % annual vs 3.239 % semi-annual), well inside the 1 pp tolerance; it would matter only for a tighter tolerance.

### Conflicts added or strengthened by this recompute
- **C3 (spread maturity): strengthened.** The stored lm-op-model spread is at maturity; the admin columns are at duration.
- **C6 (stale rule): new evidence.** `ytm_as_of` can be older than the yield it labels (item 1, XS2842095833), so any date-based stale rule can drop a current bond. Proposed fix 13 (below).
- **C18 (new): stored `spread_bund_bp` and `coupon_frequency` are unused** by the app; two spreads (stored and computed) exist for the same bond and are never compared.

### Fixes added
| # | Fix | Class | Exact change | Effort |
|---|---|---|---|---|
| 13 | Ask lm-op-model to write `ytm_as_of` as the date the yield was actually computed, and `price_as_of` for every priced bond | AMBER (other app; changes which bonds pass the stale rule) | Decision for Livio, carried out in the lm-op-model project, not here | other project |
| 14 | Add a read-only check "stored yield vs yield from stored price at the same date" to `scripts/bond-copy-check.ts` (report only, tolerance 15 bp, frequency-aware) | GREEN | Use `coupon_frequency` when present; report counts per currency | small |
| 15 | Compare the stored `spread_bund_bp` with the app's computed spread in a read-only admin/script check and log the gap | GREEN | Would settle C3/C4 with data | small |

## 10. Scores (as already reported to the coordinator)

| Dimension | Score | Note |
|---|---|---|
| SEMANTICS | 5.5 / 10 | Unchanged by section 9. Section 9 is a 10-row sample supplied by the coordinator, not a full recompute, and the price date is missing on 8 of 10; the cap of 7 for unmeasured work still applies to the rest. |
| ONTOLOGY | 4.5 / 10 | Unchanged: section 9 adds no new evidence about entities or links. |
