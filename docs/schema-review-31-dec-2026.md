# Schema review, 31 Dec 2026

Done by a fresh session (SCHEMA-REVIEW in `CLAUDE.md`) that did not make any schema change. Nothing was changed: no table, column, index or data. Every proposal below waits for Livio's yes or no, one answer per item.

How it was checked: the review script (`scripts/schema-review.ts`) on the repository, plus read-only SELECT queries on the production database (project `10bonds`, branch `production`, checked on 31 Dec 2026). Nothing was written to production.

## Short answer

- The live database matches the documented schema, with one known exception: the leftover table `bond_prices_daily` (82 tables in the repository, 83 live).
- No table is missing a primary key. No broken links exist among the 45 real database links.
- One real weakness: about 15 tables hold bond ISIN codes with no database link. A few hundred rows point to ISINs that are not in the bond code list.
- None of the 22 "merge candidates" should be merged.

---

## Item 1. The 22 "near-identical columns" merge candidates

**Answer: all 22 are false positives. Recommendation: do not merge any. Effort: none. Risk of leaving as is: none.**

- 21 of the 22 come from small key/value settings tables (two or three columns: a name and a value). They look alike because every settings table looks alike. They hold different kinds of data (limits, AI settings, broker data, research notes) and have different value types (text, number, structured data). SCHEMA-CHECKLIST (a) and (b): merge only when the data is the same kind AND points to the same lists. They do not.
- The one pair that is not a settings table, `bes_runs` and `pe_runs` (76%), are two steps of one pipeline: the second (`pe_runs`) links to the first (`bes_runs`) and each has its own child rows (`bes_bonds` versus `pe_positions`). Merging would mix two kinds of results. Keep separate.
- Optional, not recommended: `bond_import_settings`, `credit_research_settings` and `llm_settings` have identical columns (name, text value) and hold 1, 0 and 0 rows. They could in theory move into `settings`. Gain: 3 tables fewer. Risk: low but not zero (code changes, a migration, nothing else gained). Not worth it; no yes/no needed unless Livio wants fewer tables.

## Item 2. The 40 naming-pattern breaks

**Information only. Existing tables are never renamed (SCHEMA-CHECKLIST g). Recommendation: no action. Effort: none. Risk: none.**

The patterns apply to new tables only. The list stays as printed by the script; nothing to decide. Reminder for future sessions: new logs end `_log`, closed lists `_list`, settings `_settings`, caches `_cache`.

## Item 3. "Tables with no recorded approval: 82 of 82"

**Recommendation: one yes/no. Effort: small (one session, about 1 hour). Risk: none, it changes only documents and the register, not the database.**

Why 82 of 82: the approval rules (TABLE-GATE) started on 04 Dec 2026; every table older than that has no approval row. Only DEC-0005 (drop `bond_prices_daily`) touches a table, and that one is a drop, not a creation.

Proposal for Livio's yes/no: record ONE decision, "DEC-0006: the 82 tables existing on 31 Dec 2026 are accepted as the starting schema", approved by Livio on the date he says yes. A later session then points each register entry to it. This invents no approvals: it only works if Livio says yes, and it says exactly what it is (a retroactive acceptance, not a review of each table). Until then the 82 stay listed as "no recorded approval". Nothing was written to `docs/decisions.md` by this review.

Question for Livio: accept the 82 existing tables as the approved starting schema? Yes / No.

## Item 4. Documented schema against production

**Result: matches, except one table. Nothing needs to be repaired.**

What was compared: all table names and, for every table, the column names, types and not-null flags.

- Live has 83 tables, the repository builds 82. The only extra is `bond_prices_daily` (empty, no code uses it). Its drop is already approved in principle as DEC-0005 and waits for the production-change gate. Nothing else differs.
- Two tables (`users`, `efficient_portfolio_positions`) list their columns in a different order than the document (columns added later). Same columns, no difference that matters.
- Every one of the 83 tables has a primary key.
- 45 real database links exist, the same number the register knows.

### 4a. Empty tables (19 live, including `bond_prices_daily`)

Empty today: `bond_import_batches`, `bond_import_rows`, `bond_prices_daily`, `bond_runs`, `broker_settings`, `correction_requests`, `credit_research_settings`, `llm_calls`, `llm_settings`, `outreach`, `plan_limits`, `pro_access`, `risk_band_config`, `risk_premium_audit`, `risk_spread_reviews`, `seo_actions`, `seo_backlinks`, `seo_manual`, `seo_opportunities`.

Reason (from the register and table names; not verified with the owner): they are admin or logging features nobody has used yet (professional-access requests, outreach emails, correction requests, SEO manual entries and backlinks, spread reviews, bond import) or settings that fall back to defaults in code (plan limits, risk bands, AI and research settings). All have code that reads or writes them, so SCHEMA-CHECKLIST (f) is met. **Recommendation: keep them; revisit in the next monthly review.** `bond_prices_daily` is the one to drop (DEC-0005). Effort: none. Risk: none.

### 4b. Indexes

- Missing, low priority: `bond_price_weeks` is read by week (`where week >= ...`, in `lib/priceHistory.ts`) but its only index starts with ISIN, so every read scans the table (93,791 rows, about 2,450 scans, about 73 million rows read in total). It works today. **Proposal: add an index on `week`. Effort: small. Risk: low (about 1 to 2 MB, a short lock while building). Yes/no.**
- `credit_research_jobs` (17,260 rows) shows about 11,500 full scans, `efficient_portfolio_jobs` (4,880 rows) about 10,400. These are status checks on small tables; not a problem now. Watch only. No action.
- `bond_daily_prices` and `ytm_history` are read by date, which their primary keys cover. No action.
- Unused indexes: 21 indexes show zero uses, all under 0.4 MB (the largest, `bond_codes_currency_seq_key`, enforces uniqueness). Most protect database links or uniqueness, and the usage counter may have been reset recently, so zero does not prove they are unused. **Recommendation: do not drop any.**

### 4c. JSON and list columns that hold references

These hold bond ISINs or codes inside a structured or list value, so a database link cannot be put on them: `pe_positions.isins` and `bond_codes`, `shortlists.isins` and `bids`, `best_bonds.bond` (a stored copy of a bond, a cache), `bond_credit_analysis_history.row` (a deliberate snapshot), `bond_import_rows.raw` (the original import line), `seo_guides.related_slugs`. SCHEMA-CHECKLIST (c) and (d) are not met strictly, but each is a snapshot, cache or list. **Recommendation: leave as is; document them as deliberate. Effort: small. Risk: none.**

### 4d. Types and constraints

- Dates stored as text: `efficient_portfolio_holdings.maturity` and `price_as_of`, `assessment_evidence.as_of`, `weekly_email_sends.week`. `efficient_portfolio_holdings.maturity` is always in `YYYY-MM-DD` form today. **Recommendation: no change now; changing a column type on a 210,900-row table is not worth the risk for a display value.**
- Yield and price stored as `real` (about 7 digits) in `bond_daily_prices`, `bond_price_weeks` and `bond_import_rows`, but as `numeric` in `ytm_history`. Enough for display; mixed types are untidy. **Recommendation: leave.**
- Fields that should probably be limited to a fixed list (CHECK): `credit_research_jobs.status` (3 values in use), `users.subscription_status`, `users.plan` already has a check. **Proposal: add CHECK on the two status columns. Effort: small. Risk: low, but it makes the app reject any new status value until code is changed. Yes/no.**
- Timestamps: all timestamp columns are `timestamptz`. Good.

## Item 5. Data-integrity risks (read-only checks on production)

Good news:
- ISIN format: all 15 tables with ISINs hold only well-formed, upper-case ISINs. No mixed formats.
- Duplicates: no duplicate e-mail (also ignoring upper/lower case), no duplicate bond code.
- Yields and prices: no zero or negative price, no yield above 100 or below -5, no week where the minimum yield is above the maximum.
- No broken links among the 45 real links.

Needs a decision:

1. **ISINs that are not in the bond code list (`bond_codes`).** The code list is the only table that behaves like a bond master list, but nothing forces other tables to follow it:
   - `bond_price_weeks`: 408 rows, 406 different bonds
   - `risk_calc_results`: 165 rows, 64 bonds
   - `ytm_history`: 64 rows, 61 bonds
   - `credit_research_runs`: 4 rows, 1 bond
   - one more bond appears in `bond_credit_analysis`, `bond_credit_analysis_history`, `assessment_evidence`, `bond_daily_prices` and `credit_research_jobs` but not in the code list
   Why (likely, not verified): bonds that left the code list (matured, removed) while their price history stayed. These are harmless for customers today.
   **Proposal: (a) clean up the orphan rows once the owner confirms they are old, then (b) add real links from the ISIN columns to `bond_codes`.** The 45-column "no link" allowlist (DEC-0004) would shrink by about 15. Effort: medium (one migration per table, tests). Risk: medium (a link makes inserts fail if a price import brings an ISIN that is not yet coded, so the order of imports must be checked). Needs a plan and Livio's yes/no per step. Do not start before the cleanup is confirmed.
2. **One consent row with neither user nor visitor** (`consents`, 138 rows). It is legal evidence of what was shown; do not delete. **Recommendation: leave; do not add a rule that would reject it.** No action.
3. **Analysis covers fewer bonds than the code list:** `bond_credit_analysis` (6,266) is a subset of the 17,323 coded bonds (11,058 coded bonds have no analysis). Expected, not an error.

## Decisions for Livio (yes or no, one answer per line)

| # | Proposal | Effort | Risk | Recommended |
|---|----------|--------|------|-------------|
| 1 | Merge any of the 22 candidates | none | n/a | No (false positives) |
| 3 | Record DEC-0006: the 82 existing tables are the approved starting schema | small | none | Yes |
| 4a | Drop `bond_prices_daily` | already approved (DEC-0005) | low | Runs through the production gate |
| 4b | Add an index on `bond_price_weeks.week` | small | low | Yes, low priority |
| 4d | Add CHECK on two status columns | small | low | Optional |
| 5.1 | Clean orphan ISIN rows, then link ISIN columns to `bond_codes` | medium | medium | Yes to a plan first |

Everything else is information, no decision needed.

## What was not possible

- No second environment (staging) was compared, only production. The read-only queries ran with the project's database owner role through the connected Neon tool; only SELECT statements were sent.
- Usage counters (unused indexes, scan counts) cover an unknown period, so they are indications, not proof.

---

## Scores against the 9.5 target (added 31 Dec 2026)

Scope: databases (with W1) and data persistence (with W5). Scale 0 to 10. Anything not measured is capped at 7. Nothing was changed by this review, so "after" equals "before"; the number moves only when the proposals above are approved and done.

### Databases: 7.5 before, 7.5 after
Evidence for 7.5 (measured on production, 31 Dec 2026): all 83 tables have a primary key; 45 real links, none broken; documented schema matches live except the known leftover table; ISIN codes are well formed and unique; every timestamp is `timestamptz`; the schema guard test runs in CI.
What stops 9.5:
- About 15 ISIN columns have no link, and 406 + 64 + 61 + 1 bonds (about 640 rows) point to ISINs missing from `bond_codes` (item 5.1). Fix: clean up, then add links. Needs Livio's yes/no and a plan (W1 and W2 can do the work).
- Two status columns lack a CHECK (item 4d) and `bond_price_weeks(week)` has no index (item 4b). Both need Livio's yes/no.
- `bond_prices_daily` still exists (DEC-0005). Only the production-change gate can drop it (Livio's click).

### Data persistence: 7 before, 7 after (capped: key parts not measured)
Evidence: Neon point-in-time restore keeps 7 days (project setting `history_retention_seconds` = 604800, read from Neon); a manual restore test (`backup.yml`) last succeeded on 16 Dec 2026, 15 days ago, and it compares every table's row count; 17 code files use transactions, 30 use `ON CONFLICT` (safe repeat writes), 27 setup files use `create table if not exists`, and the repair scripts set a lock timeout.
Not measured, so the cap applies:
- Whether this week's Monday OneDrive backup of the 10bonds database exists and restores. It is made by the central lm-op-model backup, outside this repository. Who can check: Claude with access to that backup status, or Livio.
- A restore proof newer than 16 Dec 2026. Anyone can start `backup.yml` by hand, but that costs runner minutes and was not run (CLAUDE.md cost rule); needs Livio's go.
- A full check of lost updates and multi-step writes without a transaction (20 places update `app.users`; Stripe customer creation can race, noted in `lib/stripeCustomer.ts`). Claude (W5) can audit this.
- What survives a restart or Neon cold start: not tested.
