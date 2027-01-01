# Database performance review — 01 Jan 2027 (worker W14)

Scope: read-only look at the production Neon database (project round-rain-83749143, branch br-red-dew-b2bqyt19). Only SELECT and EXPLAIN (ANALYZE) of SELECTs were run. Nothing was written, nothing dropped.
Not available: `pg_stat_statements` is not installed (Neon `list_slow_queries` refused). Installing it writes to the database, so it was not done. Hot queries were therefore found from table scan counters (`pg_stat_user_tables`) plus reading `lib/`, not from a real slow-query log. Proposal: the owner may approve `CREATE EXTENSION pg_stat_statements` so the next review can rank by measured time.

## Result in one line
One clear win shipped: the admin credit-research overview query, **735 ms → 6.7 ms** (176,000 → 1,008 buffer reads). No new index is justified by EXPLAIN, so none is added (the schema guard and `docs/database-schema.txt` stay untouched).

## Evidence table
| # | Query (file) | Plan before | Plan after / verdict | Proposed DDL | Reversible | Size | Risk |
|---|---|---|---|---|---|---|---|
| 1 | Admin overview, 40 newest jobs joined to `bond_credit_analysis` (`lib/creditResearchDb.ts`, `overview()`) | Hash join of all 17,260 jobs with 6,464 analysis rows, reading the big `detail` JSON for every row, then sort, then limit 40. **735 ms, 176,537 buffers** | Cut the 40 newest jobs in a subquery first, then join by primary key. **6.7 ms, 1,008 buffers** (about 110x faster, 175x less reading). Same columns, same rows, same order | none (code only, shipped in this PR) | yes, revert the query | 0 | low (covered by test `lib/creditOverviewSql.test.ts`; result shape unchanged) |
| 2 | Job claim (`claimJob`, `claimJobs`) | Seq scan of 17,260 rows, 10,802 match (63%), top-N sort. 9 ms | Keep. An index cannot help when almost two thirds of the table is the answer | none | n/a | n/a | n/a |
| 3 | Bond page BES lookup (`besPublic`, `lib/bes/store.ts`), `isin = X or bond_code = X` | Bitmap-or on `bes_bonds_pkey` (PG 18 skip scan) and `bes_bonds_bond_code_idx`. 1.7 to 5.6 ms cold, about 0.03 ms warm | Keep. Already indexed | none | n/a | n/a | n/a |
| 4 | Job queue status check, `status = 'running'` (`lib/sliderSnapshot.ts`, twice per snapshot build) | Seq scan of 4,880 rows, 0.47 ms, 291 buffers. Seen 10,364 times in the counters (24 M rows read over the table's life) | Not a clear win: saves about 0.4 ms per build, twice per build | optional: `CREATE INDEX IF NOT EXISTS efficient_portfolio_jobs_running_idx ON app.efficient_portfolio_jobs (started_at) WHERE status = 'running'` | yes (drop index) | about 8 kB | low. **Not shipped**: it would change `docs/database-schema.txt` for about 1 ms |
| 5 | Credit run log counters (`workerStatus`, `overview`) on `credit_research_runs` | Seq scan of 7,516 rows, 1.6 ms (no index on `at`) | Fine today. Grows about 125 rows per day. Revisit above about 100,000 rows | optional later: `CREATE INDEX IF NOT EXISTS credit_research_runs_at_idx ON app.credit_research_runs (at)` | yes | about 100 kB | low. Not shipped |
| 6 | Bond table fingerprint (`tableFingerprint`, `lib/bonds.ts`) on `public.public_bonds` | Seq scan of 16,176 rows, 5 ms. This is the 12,653 seq scans and 201 M rows read in the counters | Keep. It is a 5 ms check that lets the site skip a full reload. `public_bonds` is the copy owned by the other app in schema `public`, so no index is added from here | none | n/a | n/a | n/a |
| 7 | Bond list reload (`lib/bonds.ts`) | Already reads only the site columns (13 Dec 2026 work), avg row 244 bytes | Keep | none | n/a | n/a | n/a |
| 8 | `bond_credit_analysis` reads (`lib/creditAnalysisDb.ts`) | Table is 80 MB, of which 67 MB is the `detail` JSON (TOAST). Live callers already avoid it (`loadEffectiveGrades`, `loadCreditAnalyses({withDetail:false})`) | Only `creditAnalysesOrNone()` still does `select *` and has **no caller**. Harmless; could be deleted in a cleanup | none | n/a | n/a | n/a |

## Tables by size (total incl. indexes and TOAST)
efficient_portfolio_holdings 88 MB (21 MB is the primary key), bond_credit_analysis 80 MB (67 MB TOAST), bond_daily_prices 35 MB, bes_bonds 23 MB (18 MB heap, 4.6 MB indexes, 35,006 rows across 4 runs), risk_calc_results 22 MB, efficient_portfolio_positions 15 MB, ytm_history 12 MB, bond_price_weeks 12 MB, public_bonds 9 MB.
Everything else is under 5 MB. The whole database is small; nothing is slow enough to need a larger change.

## Bloat
Dead rows waiting for vacuum: efficient_portfolio_holdings 41,061 of 210,900 (19%), bond_price_weeks 14,181 of 93,791 (15%), efficient_portfolio_positions 3,320 of 22,860 (15%), credit_research_jobs 2,843 of 17,260 (16%). Autovacuum handles this on its own; no action proposed, flagged only.

## Unused or rarely used indexes (read only, **no DROP proposed**)
Scans since the counters started. Most of these are foreign-key indexes the repo adds on purpose ("every foreign key has an index", 06 Nov 2026), so they stay.
- efficient_portfolio_positions_bond_1..10_idx: 6 to 29 scans each, about 3 MB together.
- efficient_portfolio_holdings_bes_run_idx (3 MB, 70 scans) and _bond_code_idx (2.8 MB, 39 scans).
- ytm_history_isin (3.9 MB, 13 scans) next to the primary key (as_of, isin). Not a duplicate (different column order), just rarely used.
- risk_calc_results_version_idx (672 kB, 55 scans), bond_codes_currency_seq_key (400 kB, 0 scans, a uniqueness rule).
- events_pkey, search_usage_pkey, consents_pkey, credit_research_runs_pkey, bond_credit_analysis_history_* : 0 scans (tiny).
Duplicate indexes found: none. Total size of the low-use list is about 16 MB, so dropping would save little; left to the owner.

## N+1 and select-star check
No N+1 pattern found in the finder, bond page, ranking or admin paths that were read (`lib/bonds.ts`, `lib/bes/store.ts`, `lib/priceHistory.ts`, `lib/creditResearchDb.ts`). The one real problem was the join order in row 1. `select *` remains in `lib/bonds.ts` (`priceAuditRaw`, admin only, 16k rows) and in single-row lookups by key; both are cheap.

## Score: 7 / 10
- Good (measured): all hot lookups are indexed or correctly scanned, the database is small, the big JSON is already kept out of the hot reads, the one 735 ms query is fixed.
- Capped at 7 because: no slow-query log exists (`pg_stat_statements` absent), so the ranking of hot queries is from counters and code reading, not from measured time; finder and ranking paths were checked by reading code and table stats, not by capturing their live SQL; the fix in row 1 is measured on production data but has not been run through the deployed app.

## What could not be verified
- Live query times of the deployed app (no `pg_stat_statements`).
- Autovacuum history (`last_autovacuum`) and cache hit ratio were not queried.
- The index proposals in rows 4 and 5 were not built or tested (no writes allowed); their gain is estimated from the scan cost above.
