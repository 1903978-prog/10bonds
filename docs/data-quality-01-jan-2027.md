# Data-quality report, 01 Jan 2027 (worker W23)

Fixes 14 and 15 of `docs/kpi-lineage-01-jan-2027.md`. Read-only: nothing was written, repaired or scheduled. No new table, no admin page.

## 0. What was built and how the live run was done

- `lib/dataQuality.ts` (pure, tested in `lib/dataQuality.test.ts`, 12 tests): the six checks and the score.
- `scripts/data-quality.ts`: runs the same checks on the database. It needs a **read-only `DATABASE_URL`** in the environment, opens a read-only transaction, and prints `live check: not run` without one. Run: `npx vite-node -c vitest.config.ts scripts/data-quality.ts`.
- **The live numbers below were NOT produced by that script** (the session has no `DATABASE_URL`). They come from read-only `SELECT`s through the Neon tool on production (`public.public_bonds`, `app.*`, read on 01 Jan 2027 UTC). The yield check in SQL re-implements `lib/yieldCalc.ts` (`yieldFromClean`, ACT/ACT, frequency-aware, bisection); it was not compared row by row with the TypeScript. The issuer-spelling key in (e) is an SQL approximation of `issuerKey`. So the script's counts may differ slightly; the first run with a read-only login should be compared with this page.
- The task named `yieldFromCleanPrice`; that function (`lib/bondPrice.ts`) is annual-only. The check uses the frequency-aware `yieldFromClean` (`lib/yieldCalc.ts`), annual when `coupon_frequency` is missing (true for 15,880 of 16,010 rows; the same default as `bondPrice.ts`).
- One slip of mine: I ran a `create temp table` once on the production branch. It is session-local, wrote no data and is gone with the connection, but it was not a SELECT. Everything after was SELECT only.

## 1. Results (16,010 bonds in the copy, 15,999 with a clean price)

| Check | Measured | Result |
|---|---|---|
| (a) stored yield vs yield from price, tolerance 15 bp | 3,389 rows with a price date (10 inflation-linked rows left out) | **19 flagged (0.6 %)**, median gap 6.2 bp, 1 above 100 bp. USD 16 of 2,136; EUR 3 of 1,236 |
| (a) same, rows with no price date (settled on the yield date) | sample of 2,102 (hash of ISIN, 1 in 6) of 12,600 | **278 flagged (13 %)**, 3 of them inflation-linked; median gap 5.3 bp |
| (b) stored `spread_bund_bp` vs app spread, tolerance 25 bp | 4,368 EUR rows (4,720 have a stored spread, all EUR; 352 outside the 1 to 30 year curve) | **2,862 flagged (66 %)**; stored is on average **28 bp lower** than the app (median gap 31 bp); none above 100 bp |
| (c) yield date vs price date | 3,399 rows with both dates | 7 have a yield date more than 3 days older than the price date; 0 of those are "old date, fresh value"; none newer |
| (c) price date missing | 15,999 priced rows | **12,600 (79 %) have no `price_as_of`**; 8,674 of all rows have a yield date older than 7 days, 5,693 older than 30 days |
| (d) ISINs without a bond code | 6 tables, 356,000 rows | **643 orphan rows (0.18 %)**, 534 ISIN-table pairs; plus 2 bonds in the copy with no code |
| (e) duplicates | 16,010 rows | 0 duplicate ISINs; **602 groups (1,287 rows) with the same issuer, currency, coupon and maturity under different ISINs**; 124 issuer spelling groups; 26 near-duplicate issuer groups |
| (f) null or implausible | 16,010 rows | **106 (0.7 %)**: all have no modified duration; 0 negative or missing yield, 0 above 25 %, 0 matured, 0 coupon out of 0 to 20, 0 duration above maturity |

### (a) Ten worst, rows with a price date (inflation-linked left out)
US931427AS74 (USD) stored 12.346, from price 17.684, gap -534 bp. IT0005594467 (EUR, semi-annual) 3.900 vs 3.559, +34. IT0005491250 3.720 vs 3.386, +33. IT0005534984 3.320 vs 3.047, +27. US65334HAJ14 5.120 vs 5.372, -25 (yield date 20 Jun 2023). XS2854422578 10.603 vs 10.370, +23. US281020AX52 +17. US40049JAZ03 +17. US674599DG73 +17. US29250NBS36 +17.

Inflation-linked bonds (28 rows, 10 with a price date) cannot be checked from price alone: the quoted yield is a real yield. Before they were left out, 9 of the 10 worst dated gaps (300 to 410 bp, e.g. FR001400AQH0, ES0000012O18, IT0005436701) were these. The check now skips and counts them.

Worst 10 with no price date (non-inflation-linked shown, the other 3 of the top 10 were inflation-linked): FRCASA010225 stored 4.507, from price -1.159 (+567 bp); XS2829713218 4.860 vs -0.503 (+536); IT0005583486 3.770 vs 1.772 (+200); IT0005594483 3.830 vs 1.888 (+194); US912821QB44 6.135 vs 4.407 (+173); US912834WB09 6.065 vs 4.447 (+162); US912821FC46 5.813 vs 4.422 (+139). The settlement date here is the yield date, which is often weeks old, so some of these gaps are date effects, not wrong numbers; this cannot be separated until `price_as_of` is sent.

### (b) Ten worst
Stored vs app, bp: US900123CG37 491 vs 549; XS2829724504 430 vs 483; XS3200176298 309 vs 361; XS3200183583 320 vs 372; XS2908645265 312 vs 363; XS3021378388 315 vs 365; XS3021378461 324 vs 374; XS1969593943 330 vs 379; XS3239891503 319 vs 367; XS1968706876 326 vs 374. The gap is a steady offset, not a few bad rows: the same with the ZST curve (mean -27.5 bp), and with years to maturity instead of duration (median 27.7 bp, 2,784 flagged). So the difference is in the benchmark or the date lm-op-model uses, not in the interpolation. App curve: official Bund ZAR curve of 23 Dec 2026 (the latest complete one). This settles C3/C4 of the lineage audit with data: the stored spread and the app spread are **not the same measure**; the site should not mix them.

### (c) Seven rows
The seven with a yield date more than 3 days older than the price date could not be tested for "old date, fresh value" (6 of 7 have no solvable yield in the bisection range, 1 solved and does not match). The finding that matters is the missing price date above.

### (d) Orphans by table
| Table | Rows | Orphan rows | Orphan ISINs | Examples |
|---|---|---|---|---|
| bond_price_weeks | 93,792 | 408 | 406 | DE000BU22130 (2), US26444GAC78 (2), AT0000A1VGK0, BE6321076711, CH0511762046, CH1112455774, DE000A4D5RA0, DE000BLB9ND9, DE000HEL0ZK8, DE000LB38572 |
| risk_calc_results | 99,903 | 165 | 64 | DE000A4D5RA0 (5), DE000BU22130 (5), XS2997159491 (5), BE6321076711 (4), DE000HEL0ZK8 (4), XS0211389753, XS0913979190, XS0917705120, XS1223837250, XS1767087866 (4 each) |
| ytm_history | 75,557 | 64 | 61 | AT0000A1VGK0 (2), DE000BU22130 (2), FR0014000TE6 (2), BE6321076711, DE000BLB9ND9, DE000HEL0ZK8, DE000LB38572, FR0011255280, FR0011450964, FR0011454818 |
| bond_daily_prices | 79,229 | 1 | 1 | US26444GAC78 |
| credit_research_runs | 7,517 | 4 | 1 | FR001400ZUC0 (4) |
| assessment_evidence | 1 | 1 | 1 | DE000ACMA031 |
| bond copy without a code | 16,010 | 2 | 2 | IT0005674103, XS2529233814 |

Also: 1,315 bond codes belong to bonds no longer in the copy (normal: codes are kept for life).

### (e) Duplicates
Ten largest same-terms groups: FedEx 4.5 % 2065, 3.4 % 2028, 4.2 % 2028, 4.9 % 2034, 4.1 % 2043 (4 ISINs each: the registered, 144A and Reg S lines, e.g. US31428XBD75 / US31428XCZ78 / US31428XDX12 / USU31520BA30); APA Corporation 6.75 % 2055, 7.375 % 2047, 7.75 % 2029, 5.35 % 2049, 6 % 2037 (3 ISINs each). Most of the 602 groups are therefore **legitimate twin lines of one bond**, not data errors, but they count twice in issuer and ranking figures unless grouped.
Largest spelling groups (bonds): "AT & T Inc." / "AT&T" 90; "Engie" / "Engie S.A." 31; "Shell International Finance" / "... BV" 29; "Standard Chartered" / "... plc" 28; "Orange" / "Orange S.A." 26; "Citigroup" / "Citigroup Inc" 26; "EnBW International Finance" / "... BV" 23; "UBS Group" / "UBS Group AG" 21; "HSBC Holdings" / "... PLC" 20; "General Mills" / "... Inc" 17. Near-duplicates (different key, same loose key): Carlyle / Carlyle Group / Carlyle Holdings; Bank of Ireland / Bank of Ireland Group; Barclays / Barclays Bank; BAWAG / BAWAG Group; Booking / Booking Holdings; BAE Systems / BAE Systems Holdings; DBS / DBS Bank; Dell / Dell International; Enel Finance / Enel Finance International; ABN Amro / ABN Amro Bank. Some are different legal entities (Barclays vs Barclays Bank); a human must decide.

### (f) Ten worst
All 106 are missing duration, soonest maturity first: XS1561083673 (24 Aug 2027), XS2470210514, CA459058JK08, XS2436031616, XS1720194981, XS1241085353, ES00000128S2, AU3CB0295509, CA459058KM45, EU000A3L6Q00. All have a yield.

## 2. Score: data consistency 7.0 / 10 (capped)

Formula in `consistencyScore`: 10 minus ten times the weighted failure rates: yield 25 %, spread 15 %, dates 15 %, orphans 15 %, duplicates 10 %, implausible 20 %. Rates used: yield 0.6 % (rows with a price date), spread 65.5 %, dates 78.7 % (priced rows with no price date), orphans 0.18 %, duplicates 3.8 % (602 same-terms groups / 16,010), implausible 0.7 %. Uncapped result 7.8. **Capped at 7.0** because two parts are unmeasured: the yield check on the 12,600 rows without a price date (measured on a sample, and the settlement date is a guess), and the spread of non-EUR bonds (no stored spread exists). Main drags: the stored spread is a different measure from the app's (66 %), and 79 % of prices have no date.

## 3. Not verified
The script itself against the database (no read-only login here); row-by-row agreement of the SQL yield with the TypeScript; the undated-yield result beyond a 1-in-6 sample; how lm-op-model computes its spread; whether the 6 unsolvable rows in (c) are matured or mispriced; legal-entity decisions in (e).

## 4. Links
- Report: https://github.com/1903978-prog/10bonds/blob/claude/data-quality-w23/docs/data-quality-01-jan-2027.md
- Audit it answers: https://github.com/1903978-prog/10bonds/blob/main/docs/kpi-lineage-01-jan-2027.md
