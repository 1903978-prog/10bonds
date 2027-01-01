# Calculator correctness QA (W27), 01 Jan 2027

Scope: independent check of the bond maths against a separately written reference. No site number was changed. No production write. Production was read with read-only SELECTs on `public.public_bonds` (200 bonds, price date mostly 30 Dec 2026).

## Result in one paragraph

The library that is meant to be the "reference" arithmetic (`lib/yieldCalc.ts`) is right: 480 synthetic bonds and 200 real bonds agree with the independent reference to under 0.01 bp, except where the end-of-month coupon convention (see D2) applies. The function the site actually uses to turn a price into a yield and a yield into a price (`lib/bondPrice.ts`) is not right for bonds that pay more than one coupon a year. On the 196 real bonds priced on 30 Dec 2026 it reproduces the feed's own clean price to within 0.05 points on only 72, and the feed's yield from the price to within 1 bp on only 63. A frequency-aware version (already in the repo as `yieldCalc`) reproduces 195 of 196 prices and 188 of 196 yields. This changes numbers users see, so it is **proposal P1 for Livio**, not a patch.

**Score, calculation correctness: 7.5 / 10.** Measured: the reference engine and the risk-loss maths score about 10; the user-visible price/yield helper scores about 4 on semi-annual (mostly USD) bonds, 9 on annual EUR bonds. Weighted by where each is used, 7.5. Not measured: yield to worst on real callable bonds (no `call_date` is filled in the database: 0 of 16,010), inflation-linked and amortizing bonds, floating-rate bonds, and settlement lag (T+1/T+2).

## Method

- Reference: a scratch script `ref.ts` (not committed; kept in the session scratchpad) uses its own day-number arithmetic, ICMA ACT/ACT with and without the end-of-month rule, 30/360 US, analytic Macaulay and modified duration, yield by bisection, yield to worst, linear curve interpolation.
- Grid 1, synthetic: 480 bonds. Coupons 0 / 0.5 / 2 / 4.5 / 8 / 12, frequency 1 / 2 / 4, 4 months to 30 years, yields -0.5% to 15%, settlements including 29 Feb 2024, 28 Feb 2028, month-ends, settlement exactly on a coupon date (120), month-end maturities (120), odd day offsets (120). Plus 120 callable bonds for yield to worst.
- Grid 2, real: 200 bonds from `public.public_bonds` (ordered by md5 of ISIN, clean price, feed yield and duration present). Coupon frequency is stored for only 130 of 16,010 bonds, so it was assumed: USD and Italian 2 a year, other EUR 1 a year. US corporates were also run on 30/360.
- Thresholds as briefed: 1 bp yield, 0.01 years duration, 0.5 percent accrued.

## Agreement rates

| Check | Compared | Within threshold |
|---|---|---|
| `yieldCalc.yieldFromClean` vs true yield, synthetic | 480 | 465 (15 over 1 bp, all D2; with the same end-of-month rule 480/480, max 8e-12 bp) |
| `yieldCalc.accrued` vs reference, synthetic | 480 | 454 (26 over 0.5 percent, all D2, largest absolute gap 0.04 per 100) |
| `yieldCalc.dirtyPrice`, synthetic | 480 | 464 (16 over 0.01, all D2) |
| `yieldCalc.modifiedDuration`, synthetic | 480 | 480 (max 0.0028 years, the one-bp bump) |
| `yieldCalc.yieldToWorst`, 120 callables | 120 | 120 (same worst date in all 120) |
| `yieldCalc` on 200 real bonds | 200 | 200 (max 0.08 bp) |
| `curveYield` vs reference interpolation | 392 | 392 (null outside the curve in both) |
| `bondPrice.yieldFromCleanPrice` vs true yield, synthetic annual coupon | 159 | 137 (22 over 1 bp, max 6 bp: ACT/365 and leap years on short bonds at high yields) |
| same, synthetic semi-annual | 154 | 53 (max 71 bp) |
| same, synthetic quarterly | 167 | 59 (max 140 bp) |
| `bondPrice.yieldFromCleanPrice` vs feed yield, real EUR | 74 | 64 (max 3 bp) |
| same, real USD | 126 | 0 (median 8.8 bp, up to 25 bp excluding one feed outlier) |
| `bondPrice.cleanPriceFromYield(feed yield)` within 0.05 of feed price, all real | 196 | 72 |
| same, proposed frequency-aware price | 196 | 195 |
| `bondPrice.yieldFromCleanPrice` within 1 bp of feed yield, all real | 196 | 63 |
| same, proposed | 196 | 188 |
| Feed `modified_duration` vs reference modified duration | 200 | 191 to 193 (within 0.01 years, depending on day count used for US corporates) |
| Feed `gross_ytm` vs reference annual-effective yield | 200 | 190 (within 1 bp, median 0.07 bp) |
| Feed `gross_ytm` vs reference stated semi-annual yield | 200 | 72 |

Conclusions on the feed: `gross_ytm` is an annual-effective yield (for a semi-annual bond it is about 6 to 9 bp above the quoted semi-annual yield); `modified_duration` is Macaulay divided by one plus the stated periodic yield, the usual convention. Both are internally consistent. The exceptions are not all itemised; the largest are US931427AS74 (feed 12.35% against 17.2% from its own price of 65.95, a data problem to check), US65334HAJ14 (price dated 20 Jun 2023, stale) and IT0005494239 (duration 5.337 against 5.303). The rest of the 10 yield exceptions are 1 to 15 bp on USD bonds and were not investigated.

## Disagreements larger than the thresholds

| # | Where | What | Which is right | Size |
|---|---|---|---|---|
| D1 | `lib/bondPrice.ts:22-30` (price from yield), `lib/bondPrice.ts:34-` (yield from price) | One coupon a year at the full rate, ACT/365, for every bond; stored `coupon_frequency` is unused. | Reference (`lib/yieldCalc.ts`). | Yield: USD semi-annual median 8.8 bp, up to 25 bp on real bonds; quarterly up to 140 bp synthetic. Price: USD median 0.42 points, 51 of 123 over 0.5 points, 95th percentile 1.26. EUR annual: median 0.02 points. |
| D2 | `lib/yieldCalc.ts:9` (`addMonths`), `:12-` (`couponSchedule`) | No end-of-month rule: a bond maturing on 30 April with semi-annual coupons gets coupons on 30 October, the ICMA end-of-month rule gives 31 October. | Not a bug on its own: many bonds do pay on the 30th. Only a convention choice, and the data has no flag for it. | Accrued up to 0.04 per 100, yield up to 7 bp on a 4-month 15% zero coupon, under 0.3 bp on normal bonds. |
| D3 | `lib/ranking.ts:44` | Loss-adjusted yield uses the modified duration as the default horizon, while the chance of loss uses the years to maturity (`lifeYears`). | Methodology choice, documented in the comment above `rankBonds`. | Expected loss moves by 0.02 points a year for BB− 13.7 duration against 22.9 years, 0.22 points for a B bond with duration 6 and 10 years left. |
| D4 | `lib/riskPay.ts:16`, `lib/expectedLoss.ts:59` against `lib/bes/math.ts:34` | Annual default chance is the simple average (cumulative divided by years) in risk pay and ranking, and the compound equivalent in the BES. | Compound is the mathematically equivalent constant rate. | 10-year BB−: 1.52 against 1.64 percent a year; B: 2.31 against 2.59; B− 15 years: 2.36 against 2.87. The ranking and the BES therefore disagree on the same bond by up to 0.5 points a year. |
| D5 | `lib/expectedLoss.ts:57` | Horizons under one year are read as one year (`Math.max(1, years)`), so annual loss is overstated for a 3-month bond. | Conservative by design. | Only bonds with under 1 year left. |

No clear bug was found that is safe to patch without changing a user-visible number, so no production file was changed. The new tests pass today; P1 is pinned by a "KNOWN GAP" test that must be updated when P1 is approved.

## Proposals for Livio (each changes numbers users see; nothing applied)

**P1. Make price-from-yield and yield-from-price use the bond's coupon frequency and actual/actual** (`lib/bondPrice.ts`, used by `lib/priceHistory.ts`, `lib/portfolioAnalysis.ts`, `lib/priceIntegrity.ts`, `lib/shortlist.ts`). Frequency would come from `coupon_frequency` with the rule USD and Italy 2, other EUR 1 until the column is filled; the yield convention stays annual-effective to match the feed. Evidence on 196 real bonds:

| Bond | Coupon, maturity | Feed yield | Feed price | Site price today | Proposed price |
|---|---|---|---|---|---|
| US23291KAK16 | 3.40%, 21 Nov 2049 | 6.3962 | 65.12 | 64.435 | 65.117 |
| US59156RCE62 | 5.375%, 16 Jul 2033 | 5.6478 | 98.94 | 98.479 | 98.938 |
| US74432QCK94 | 5.20%, 18 Mar 2035 | 5.9490 | 95.72 | 95.190 | 95.716 |

| Bond | Price | Feed yield | Site yield from price today | Proposed |
|---|---|---|---|---|
| US59156RCE62 | 98.94 | 5.6478 | 5.561 | 5.647 |
| US25278XAY58 | 98.77 | 5.6671 | 5.586 | 5.666 |
| US74432QCK94 | 95.72 | 5.9490 | 5.863 | 5.948 |

Agreement with the feed: price 72 of 196 becomes 195 of 196; yield 63 of 196 becomes 188 of 196. Class: `lib/bondPrice.ts` is not RED in `docs/delegation/policy.json`; it changes displayed figures, so it needs Livio's decision first. Small follow-up: after the fix, fill `coupon_frequency` for the 15,880 bonds where it is empty.

**P2. Use one annual default-rate definition** (D4): pick compound (BES) or simple (risk pay, ranking) and use it everywhere. Moves risk-pay and ranking figures by up to 0.5 points a year for B-rated long bonds.

**P3. Look at US931427AS74** (feed yield 12.35%, 17.2% from its own price). Data, not code.

## Tests added

`lib/calcProperties.test.ts` (13 tests, in `npm test`): a self-contained ICMA reference against `yieldCalc` on a 300+ bond grid (price, accrued, yield round trip, modified duration); higher price gives lower yield, for both `yieldCalc` and `bondPrice`; zero-coupon and par closed forms; yield to worst never above yield to maturity; curve interpolation and spread in bp; expected loss against an independent linear read of the default table; monotonic default chance in notch and horizon; risk pay formula with a worked example; and the KNOWN GAP pin for P1.

## Not verified

Call schedules (none stored), floating and inflation-linked bonds, settlement lag, and the real-bond frequency (assumed for 198 of 200 bonds).
