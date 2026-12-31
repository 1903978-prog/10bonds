# Data freshness and data quality, 31 Dec 2026 (worker W5)

Status: findings from read-only GETs and SELECTs on 31 Dec 2026. Updated the same day after Livio's decision (his button press, relayed by the coordinator): **the bond copy stays WEEKLY (Mondays)**, see section 10. No production data, setting, secret or workflow was changed. No price or date was invented or back-filled.
Class: AMBER at least (changes what users see: the stale rule, see section 10; read-only checker and docs are GREEN). Release approval is Livio's, not requested here.

## 1. The short answer

1. **The site's bond table has not been written since 22 Dec 2026 01:34 UTC** (newest `ytm_as_of`; newest `last_refresh_attempt_at` 22 Dec 01:31 UTC). Nothing arrived on Monday 28 Dec either.
2. **lm-op-model itself is alive and fresh.** Its public status page (https://lm-op-model.fly.dev/api/version) shows a price run that finished on 31 Dec 2026 03:24 UTC (17,090 bonds attempted, 11,671 prices refreshed). So prices are collected there; the step that copies them into the 10bonds table is what stopped. lm-op-model holds 17,258 live bonds; the 10bonds copy holds 16,176.
3. **Why it stopped is NOT knowable from this repository.** The writer is `server/publicBondExport.ts` in lm-op-model (login `PUBLIC_EXPORT_DATABASE_URL`). lm-op-model's status page says all heavy jobs are switched off by the setting `HEAVY_JOBS_OFF` ("Livio's cost decision", since 04 Dec 2026), with only `price-pass`, `find-ratings`, `range-onvista`, `sovereign-lr`, `catalogue-pipeline` allowed. The export is not on that allowed list. That matches the coordinator's note that the daily export schedule was switched off on 05 Dec. It is a likely cause, not a proven one.
4. **The ranking did not lose bonds.** 2,124 vs 2,889 is explained by the freshness rule (section 4).

## 2. The data path, end to end

| Step | Where | Who / what | Schedule |
|---|---|---|---|
| Collect prices and yields from feeds (onvista, TradingView, Boerse Frankfurt, Deutsche Boerse, Tradegate ...) | lm-op-model (other repo, other database) | `price-pass` job | daily 01:30 UTC; next 01 Jan 2027 01:30 UTC; ran 31 Dec 01:30-03:24 UTC |
| Copy rows into `public.public_bonds` in the **10bonds** Neon database | lm-op-model `server/publicBondExport.ts` | login `PUBLIC_EXPORT_DATABASE_URL` (write) | daily until 22 Dec; **no write since** |
| Read the copy | this repo, `lib/bonds.ts` `reload()` | read-only login `tenbonds_reader`; one read every 2-hour window, skipped when the table fingerprint is unchanged | automatic |
| Judge freshness | `lib/dataHealth.ts`, `/api/health/data`, `.github/workflows/data-watch.yml` | red when newest yield is more than 8 days old | daily 07:30 UTC |
| Backup | central lm-op-model backup to OneDrive | Monday only (policy 16 Dec 2026) | lm-op-model's status page lists `10bonds` as **overdue** (last validated 21 Dec 2026 07:09 UTC; the other apps 28 Dec) |

This repo never writes `public.public_bonds`. Nothing in this repo can refill it. The only other row-level writer found is the admin "Refresh prices" button, which only inserts a request row into `app.refresh_requests`. One such request has sat in status `pending` since 24 Oct 2026 and was never picked up.

Inside this repo the wording was mixed (weekly in the alarm, daily in README, comments and docs): the copy actually ran nightly until 22 Dec (the copy holds yield dates up to 22 Dec 2026, with 2,000-3,100 bonds on each of 16, 17 and 21 Dec). The owner's 19 Dec decision was "keep weekly, be honest", confirmed on 31 Dec: weekly. Section 10 makes the code and docs agree.

## 3. What is wrong, in numbers (read-only queries, 31 Dec 2026)

| Check | Result | Verdict |
|---|---|---|
| Rows / distinct ISINs | 16,176 / 16,176 | no duplicates |
| ISIN format (2 letters + 9 + 1 digit, upper case, trimmed) | 0 bad | OK (check digit not testable in SQL; run the new checker) |
| Yield null / zero / negative / above 25 % | 0 / 0 / 0 / 0 | OK |
| Duration missing | 110 bonds (left out of the site by the loader) | known, harmless |
| Price null / zero / negative | 11 / 0 / 0 | the 11 have no price and no source; their yields are from 05 Dec |
| Price outside 20-200 | 1: IT0006526609 (BEI 2029 zero coupon, 204.72, Borsa Italiana, yield 3.51 %) | looks like a real zero-coupon price, check once |
| Currency not a 3-letter code | 0 | OK. Mix: 4,533 EUR, 11,605 USD, 38 other |
| Rating mismatch (resolved empty although an agency rating exists, or the reverse) | 0 / 0 | OK. 910 bonds have no resolved rating at all (never shown) |
| Bonds past maturity still in the copy | 0 | OK |
| Dates in the future | 0 | OK |
| **Price without its own date (`price_as_of` empty)** | **12,897 of 16,165 priced bonds (80 %)** | **wrong source data**: only `Boerse Frankfurt` rows (3,268) carry `price_as_of` |
| Price date older than 7 days | all 3,268 dated rows (newest 21 Dec 2026, oldest 20 Jun 2023, 20 before Dec 2026, 2 before 2026) | stale |
| Yield date spread | 22 Dec: 206, 21 Dec: 2,135, 18 Dec: 872, 17 Dec: 3,114, 16 Dec: 2,008, older: the rest | the copy is half-fresh |
| Refresh status in the copy | ok 10,984; no_quote 4,461; timeout 720 | feed gaps, written by lm-op-model |

Prices per source (all have a source except the 11 bonds above): onvista 3,770; TradingView 3,372; Boerse Frankfurt 3,268 (the only dated source); Deutsche Boerse 2,116; Tradegate 1,718; deutsche-boerse-import 1,506; Business Insider 228; Borsa Italiana 105; finanzen.ch 82.

Also seen on lm-op-model's own page: one ISIN there fails its check digit ("DE000BU27007 Germany Tf 2,3% Fb33"), so a catalogue row needs a correct ISIN. That is lm-op-model's table, not ours.

## 4. Why the ranking shows 2,124 bonds, not 2,889 (11 Nov entry in `docs/execution-ledger.md`)

No bonds were lost from the table (rows 16,154 on 11 Nov, 16,176 now). The ranking list is the EUR list after these cuts:

- EUR bonds in the copy: 4,533. With yield, duration, modelled structure and a rating: 3,542.
- The "stale yield" rule (`lib/bonds.ts` `dropStale`, `lib/portfolioSpec.ts`: more than 5 trading days behind the newest yield) removes the bonds whose yield was not refreshed recently: **1,234 EUR rated bonds** are older than 7 days against the newest date, leaving 2,308 fresh.
- The outlier rule removes about 180 more, giving 2,124.

On 11 Nov the yield history (`app.ytm_history`) holds 2,600-2,700 bonds for each working day. After 04 Dec it holds only 100-700 a day, which fits fewer bonds being refreshed; the stale rule now cuts bonds that used to pass (the history table's exact write rule was not checked). Separately, **344 ISINs** that had a yield on 05-11 Nov are no longer in the copy at all (left the lm-op-model catalogue; matured, delisted or filtered; the 10bonds side cannot tell which). 874 ISINs that had a yield then still sit in the copy with a yield older than 15 Dec.

So the drop is the stale-data rule working as designed on a copy that is no longer refreshed daily. Restoring the daily copy brings the number back toward 2,889.

## 5. Who can fix what

| Problem | Where it lives | Who can fix it |
|---|---|---|
| Copy not written since 22 Dec | lm-op-model (export step, `HEAVY_JOBS_OFF`) | **lm-op-model project / Livio's cost switch** |
| 80 % of prices without `price_as_of` | lm-op-model export (it sends `price_as_of` only for one source) | lm-op-model project |
| `price_stale` and `price_confirmed` columns do not exist in the copy | lm-op-model export (asked for on 25 Oct, `docs/handover/price-integrity.md`) | lm-op-model project |
| 11 bonds with no price, 1 odd price, bad catalogue ISINs | lm-op-model data | lm-op-model project |
| Pending refresh request since 24 Oct, never picked up | lm-op-model has no step reading `app.refresh_requests` (`docs/handover/refresh-requests.md`) | lm-op-model project |
| 10bonds backup overdue (last 21 Dec) | central backup in lm-op-model | lm-op-model project |
| Alarm text unclear, no repeatable quality check | this repo | done in this change |

## 6. What lm-op-model (or Livio) must supply to restart it

Nothing secret needs to be sent to this repo. The lm-op-model project needs to do the following, in order:

1. Say whether the public bond export step is part of an allowed job. Its status page lists the allowed jobs; the export is not named. Either add the export to `HEAVY_JOBS_ALLOW` or give it its own schedule. (Only Livio can change the cost setting; agents do not.)
2. Run the export once now. Success looks like: https://10bonds.com/api/health/data shows `"ok":true` and a newest date of today; `last_refresh_attempt_at` in `public.public_bonds` moves.
3. Keep it weekly, written every Monday (Livio, 31 Dec 2026). The site's one stale rule is 8 days (section 10), so a copy written late on Tuesday is still fine; a missed Monday raises the alarm on Wednesday.
4. While there: send `price_as_of` (the quote's own time) for every priced bond, and `NULL` when it is unknown. Do not send the yield date in its place.

## 7. Price-date rules (this change, no invented dates)

- A price's date is only its own `price_as_of`. A bond with a price and no `price_as_of` has an **unknown price date**; it is counted and reported, never given the yield date or today's date (`priceDateOf` in `lib/bondCopyChecks.ts`).
- The admin freshness figures no longer mix the two dates (section 10, item d): yield date and price date are counted and labelled separately.

## 8. What changed in the repo (one PR, no release requested)

- `lib/dataHealth.ts`: the alarm now names the newest date and the next step ("lm-op-model must run its bond export again; this site only reads the copy"), with the date in the `22 Dec 2026` format. Test updated.
- `lib/bondCopyChecks.ts` (+ test): pure per-row rules (ISIN format and check digit, null/zero/negative/implausible yield and price, price without source or own date, future dates, matured). It reports and never repairs.
- `scripts/bond-copy-check.ts`: read-only report (counts only) over the copy. Needs a read-only `DATABASE_URL`, otherwise prints "not run".
  Run: `npx vite-node -c vitest.config.ts scripts/bond-copy-check.ts`

## 9. Recommended action (one)

**Ask the lm-op-model project to run the public bond export now and keep it running every Monday** (and send `price_as_of` for every price). Until then the site is serving yields up to 10 days old, which the site already says to visitors in its yellow note.

Not verified: why the export stopped (needs lm-op-model's logs and its `HEAVY_JOBS_ALLOW` setting), and whether the 344 missing ISINs left the catalogue on purpose.

## 10. Weekly copy: one stale rule (Livio, 31 Dec 2026)

Decision: the copy stays weekly, written on Mondays.

**(a) One rule, one number.** `lib/staleRule.ts` holds `STALE_DAYS = 8` calendar days, read by: the data alarm (`lib/dataHealth.ts`), the site's stale-yield cut (`lib/bonds.ts` dropStale through `PORTFOLIO_SPEC.staleDays`), the BES, the risk premium, the net spread, the price checks (`lib/priceIntegrity.ts`) and the admin counters. Before: 5 trading days, 7 days, 8 days and 7 days in four places.
Why 8: one weekly cycle (7 days) + 1 day of margin for a late run. A copy written on Monday stays fresh until the next Monday's run and one more day.
Honest limit: no number can promise that a healthy weekly copy hides nothing. Even on lm-op-model's fresh run of 31 Dec, 5,421 of 17,220 priced bonds had a quote older than 7 days (illiquid bonds). Those are cut by the relative rule on purpose; 8 days only removes the weekend edge of the old 5-trading-day rule.

**(b) The alarm** fires when the newest yield is more than 8 days old, i.e. a Monday copy was missed: not on Tuesday (late run, 8 days), on Wednesday morning's watch (9 days). Message: "a Monday copy from lm-op-model was missed ... Next step: lm-op-model must run its bond export again". Tested for Sunday, Monday, Tuesday (quiet) and Wednesday (alarm).

**(c) Daily/nightly wording fixed** (weekly now) in: README.md, `lib/bonds.ts` comments, `lib/secvalQuality.ts` (text sent to secval), `lib/schemaMap.ts` and the generated `docs/schema-map.md`, `docs/fk-register.md`, `docs/PORTFOLIO_SPEC.md`, `docs/BES.md`, `lib/bes/calc.ts`, `lib/bestTable.ts`, `lib/accounts.ts`, `lib/riskPremium/benchmark.ts`, `components/BesAdmin.tsx`, `app/embed/yields/route.ts`, `app/api/admin/bund-curve/route.ts`, and the public page `app/how-we-calculate/page.tsx` (now says "more than 8 days older than the newest price in our data" and "refreshed weekly").
**Left for others (not edited here):**
- `docs/OPERATIONS.md` lines 41-44 ("runs every morning ... weekly Monday copy ... (never within the normal weekly cycle)") and line 53; W10's PR 624. The 8-day number is still right; only the wording "weekly copy has probably stopped" is now "a Monday copy was missed".
- `.github/workflows/data-watch.yml` lines 1-3 (RED file): title "Daily data watch", "yields at most 4 days old" (the real limit is 8) and "the daily copy from lm-op-model stopped". The daily watch itself is fine (it checks every morning).
- `docs/execution-ledger.md` and `docs/livio-asks.md` history rows are records, not edited.
- Wording elsewhere that says "daily" about OTHER jobs (nightly builds, SEO once a day) is unrelated and was left.

**(d) Admin freshness no longer mixes dates.** The data page (`/admin/data-coverage`, `components/AdminData.tsx`) now shows the YIELD date block (all bonds) and a separate PRICE date block (priced bonds only, "priced bonds without a price date" counted and never filled from the yield date). The per-currency card (`components/PriceFreshnessCard.tsx`) is renamed "Yield freshness (by yield date)" and reads the yield date only (it used `coalesce(price_as_of, ytm_as_of)` before).

**(e) Tests that fail without the change:** `lib/portfolioSpec.test.ts` (8 days kept, 9 dropped; old rule dropped an 18 Oct quote against 26 Oct), `lib/dataHealth.test.ts` (one number shared by all checks; weekly cycle quiet through Tuesday, alarm Wednesday, message names 21 Dec 2026).

**(f) What it does to the live site, in numbers** (same read-only data, 31 Dec 2026; newest yield in the copy 22 Dec 2026 01:34 UTC):

| Count | Old rule | New rule |
|---|---|---|
| EUR bonds with yield, duration, modelled, rated | 3,542 | 3,542 |
| of them passing the stale cut and price check | 2,308 | 2,391 (+83, all with a yield dated 14 Dec) |
| Ranking shows today (EUR, after the outlier rule) | 2,124 | about 2,200 (estimate: the outlier rule removed 184 of 2,308 = 8 %, applied to 2,391; the exact figure needs the full loader on the data) |
| EUR rated bonds that come back | - | +83 |
| Price-check effect (7 to 8 days on `price_as_of`) | - | 0 bonds change |

Class: **AMBER** (it changes which bonds users see and the public wording). The big gap (1,151 EUR rated bonds still cut) is the stopped export: with a fresh Monday copy the cut falls back to the bonds that really have no recent quote. Not verified: the effect on a healthy weekly copy (none exists yet).

Links:
- https://10bonds.com/api/health/data
- https://10bonds.com/api/health/ranking
- https://lm-op-model.fly.dev/api/version
