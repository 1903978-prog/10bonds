# KPI glossary

One line per KPI: definition, function, source, unit. Generated from `lib/kpiGlossary.ts` by `npx vite-node -c vitest.config.ts scripts/kpi-glossary.ts`; `lib/kpiLineage.test.ts` fails when a listed function is no longer exported. Line numbers are as of generation; the test checks the name, not the line. Background and open conflicts: `docs/kpi-lineage-01-jan-2027.md`.

Units: Percent = 0 to 100 (5.0 means 5 %); Fraction = 0 to 1; bp = basis points (`lib/units.ts`).

| KPI | Definition | Function | Source | Unit |
|---|---|---|---|---|
| Risk score (1 to 10) | 1 lowest risk, 10 highest; from the 10BONDS score if present, else the worst of S&P, Moody's, Fitch, moved down by debt rank. | `lib/ratings.ts:96` `bondRisk` | public_bonds.lr_score, rating_sp, rating_moodys, rating_fitch | integer 1..10 |
| Risk score of a 10BONDS score | 10 minus the tens of the 0..100 score (90+ = 1). | `lib/ratings.ts:36` `riskOfLr` | public_bonds.lr_score | integer 1..10 |
| Risk score of a notch | Risk level of a notch on the S&P-style scale (AAA = 0), from the one table in lib/riskTable.ts. | `lib/ratings.ts:91` `riskOfNotch` | lib/riskTable.ts RISK_BY_NOTCH | integer 1..10 |
| Notch | Position on the S&P-style scale, AAA = 0; 10BONDS-score bonds use the middle notch of their band. | `lib/ratings.ts:49` `bondNotch` | as risk score | integer 0..20 |
| Weakest notch of a risk level | The weakest notch inside a risk score (filter 'highest risk accepted'). | `lib/ratings.ts:101` `maxNotchOfRisk` | lib/riskTable.ts | integer 0..20 |
| Default chance (PD), per cent | Chance in % that the bond defaults before it matures: default table at its notch and remaining life. | `lib/tiers.ts:71` `pdOf` | constant DEFAULT_RATES (lib/seo/defaultRates.ts); sovereign table lib/sovereign.ts | Percent, 0..100 (not a fraction) |
| Cumulative default chance | Cumulative default probability over `years` for a notch, read linearly between the published years. | `lib/expectedLoss.ts:24` `cumulativeDefault` | DEFAULT_RATES | Percent, 0..100 |
| Bond default chance | A bond's chance of defaulting before it matures. | `lib/expectedLoss.ts:72` `bondLossChance` | DEFAULT_RATES | Percent, 0..100 |
| Expected loss per year | Cumulative default chance divided by years, times loss given default. | `lib/expectedLoss.ts:42` `expectedLoss` | DEFAULT_RATES, LGD by debt rank (lib/seniority.ts) | Percent per year |
| Loss-adjusted yield | Gross yield minus the yearly expected loss (horizon: the duration passed in). | `lib/expectedLoss.ts:48` `lossAdjustedYield` | public_bonds.gross_ytm, DEFAULT_RATES | Percent per year |
| Expected loss of a list (life loss) | Average over the bonds of default chance to maturity times LGD. | `lib/expectedLoss.ts:67` `listLifeLoss` | DEFAULT_RATES | Percent of money over the life (not per year) |
| Chance of at least one default in a list | 1 minus the product of each bond's survival, bonds independent. | `lib/expectedLoss.ts:58` `listLossChance` | DEFAULT_RATES | Percent |
| Loss given default | Share lost in a default: 60 % senior, 75 % senior non-preferred, 90 % subordinated. | `lib/seniority.ts:41` `lgdOf` | public_bonds seniority text | Fraction |
| Years to maturity (life) | Days from the yield date (else today) to maturity divided by 365.25. | `lib/lifeYears.ts:5` `lifeYears` | public_bonds.maturity, ytm_as_of | years |
| Spread over the Bund | Bond yield minus the government curve read at the given years, whole bp (callers pass duration or maturity, see conflict C3). | `lib/bundSpread.ts:7` `spreadBp` | Bund curve (lib/riskPremium/benchmark.ts) | bp, integer |
| Risk Pay (admin) | Spread divided by expected loss per year; net = difference. | `lib/riskPay.ts:14` `riskPay` | spread and default chance | ratio; bp |
| BES cumulative default chance | Cumulative default probability interpolated on survival between table years. | `lib/bes/math.ts:9` `cumulativePd` | default table rows (per cent) | Fraction, 0..1 |
| BES annual equivalent default chance | Constant yearly probability giving the same cumulative probability. | `lib/bes/math.ts:36` `annualEquivalentPd` | as above | Fraction per year |
| BES annual loss | Annual equivalent default chance times LGD times 10,000. | `lib/bes/math.ts:42` `annualLossBp` | as above | bp per year |
| BES score | Percentile rank of net spread among peers (at least 20 peers). | `lib/bes/calc.ts:167` `calculateBes` | bond copy, benchmark curves, default tables | 0..100 |
| Search allowance | Counted searches per Rome calendar day for a plan (a 15-minute session counts once). | `lib/searchQuota.ts:38` `limitFor` | app.plan_limits, SEARCH_LIMITS (lib/limits.ts) | count per day |
| The one stale rule | A bond or price is stale when its date is more than this many calendar days behind the newest yield. | `lib/staleRule.ts:10` `STALE_DAYS` | constant (owner decision 31 Dec 2026) | calendar days |
