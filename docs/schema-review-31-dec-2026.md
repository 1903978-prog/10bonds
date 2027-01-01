# Schema review, 31 Dec 2026

Done by a fresh session (SCHEMA-REVIEW in `CLAUDE.md`) that did not make any schema change. Nothing was changed: no table, column, index or data. Every proposal below waits for Livio's yes or no, one answer per item.

How it was checked: the review script (`scripts/schema-review.ts`) on the repository, plus read-only SELECT queries on the production database (project `10bonds`, branch `production`, checked on 31 Dec 2026). Nothing was written to production.

## Short answer

- The live database matches the documented schema, with one known exception: the leftover table `bond_prices_daily` (82 tables in the repository, 83 live).
- No table is missing a primary key. No broken links exist among the 45 real database links.
- ISIN columns have no database link on purpose (DEC-0006, approved 31 Dec 2026). A few hundred rows point to ISINs that are not in the bond code list: historical bonds, left as data.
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

**Status: approved by Livio on 31 Dec 2026** (his own button press, relayed by the coordinator), as the retroactive acceptance of the 82 existing tables as the starting schema. It is recorded as **DEC-0007 in PR 626** (by W1). This review adds no decision row, so `docs/decisions.md` has one editor. It is an acceptance of the starting schema, not a review of each table.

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

1. **ISINs that are not in the bond code list (`bond_codes`).** Found on production, 31 Dec 2026:
   - `bond_price_weeks`: 408 rows, 406 different bonds
   - `risk_calc_results`: 165 rows, 64 bonds
   - `ytm_history`: 64 rows, 61 bonds
   - `credit_research_runs`: 4 rows, 1 bond
   - one more bond appears in `bond_credit_analysis`, `bond_credit_analysis_history`, `assessment_evidence`, `bond_daily_prices` and `credit_research_jobs` but not in the code list
   **Decision (relayed from the coordinator, with W1's PR 626 as the record): leave as data, no repair.** These are historical bonds that left the feed, none is still in the public bond list, and all are well formed. This review did not itself check the public bond list. **DEC-0006 approved:** 44 columns stay without a database link, reasons in `docs/fk-register.md` section 6; the 14 ISIN columns are deliberately NOT linked, because new bonds are written before their code exists and a parent table is not worth it. This replaces my earlier proposal to clean the orphans and add links to `bond_codes`.
2. **One consent row with neither user nor visitor** (`consents`, 138 rows). It is legal evidence of what was shown; do not delete. **Recommendation: leave; do not add a rule that would reject it.** No action.
3. **Analysis covers fewer bonds than the code list:** `bond_credit_analysis` (6,266) is a subset of the 17,323 coded bonds (11,058 coded bonds have no analysis). Expected, not an error.

## Decisions for Livio (yes or no, one answer per line)

| # | Proposal | Effort | Risk | Recommended |
|---|----------|--------|------|-------------|
| 1 | Merge any of the 22 candidates | none | n/a | No (false positives) |
| 3 | Accept the 82 existing tables as the starting schema | done | none | Approved 31 Dec 2026, DEC-0007 in PR 626 |
| 4a | Drop `bond_prices_daily` | already approved (DEC-0005) | low | Runs through the production gate |
| 4b | Add an index on `bond_price_weeks.week` | small | low | Yes, low priority |
| 4d | Add CHECK on two status columns | small | low | Optional |
| 5.1 | Clean orphan ISIN rows, then link ISIN columns to `bond_codes` | n/a | n/a | Closed: DEC-0006, no links, no repair |

Everything else is information, no decision needed.

## What was not possible

- No second environment (staging) was compared, only production. The read-only queries ran with the project's database owner role through the connected Neon tool; only SELECT statements were sent.
- Usage counters (unused indexes, scan counts) cover an unknown period, so they are indications, not proof.

---

## Scores against the 9.5 target (added 31 Dec 2026)

Scope: databases (with W1) and data persistence (with W5). Scale 0 to 10. Anything not measured is capped at 7. Nothing was changed by this review, so "after" equals "before"; the number moves only when the proposals above are approved and done.

### Databases: 7.5 before, 8 after (the rise is only because the open ISIN question is now decided; no database change)
Evidence for 7.5 (measured on production, 31 Dec 2026): all 83 tables have a primary key; 45 real links, none broken; documented schema matches live except the known leftover table; ISIN codes are well formed and unique; every timestamp is `timestamptz`; the schema guard test runs in CI.
What stops 9.5:
- ISIN columns without a link are now a deliberate, approved choice (DEC-0006, PR 626), so this is no longer a blocker once PR 626 is merged. The orphan ISIN rows are historical bonds, left as data.
- Two status columns lack a CHECK (item 4d) and `bond_price_weeks(week)` has no index (item 4b). Both need Livio's yes/no.
- `bond_prices_daily` still exists (DEC-0005). Only the production-change gate can drop it (Livio's click).

### Data persistence: 7 before, 7 after (capped: key parts not measured)
Evidence: Neon point-in-time restore keeps 7 days (project setting `history_retention_seconds` = 604800, read from Neon); a manual restore test (`backup.yml`) last succeeded on 16 Dec 2026, 15 days ago, and it compares every table's row count; 17 code files use transactions, 30 use `ON CONFLICT` (safe repeat writes), 27 setup files use `create table if not exists`, and the repair scripts set a lock timeout.
Not measured, so the cap applies:
- Whether this week's Monday OneDrive backup of the 10bonds database exists and restores. It is made by the central lm-op-model backup, outside this repository. Who can check: Claude with access to that backup status, or Livio.
- A restore proof newer than 16 Dec 2026. Anyone can start `backup.yml` by hand, but that costs runner minutes and was not run (CLAUDE.md cost rule); needs Livio's go.
- A full check of lost updates and multi-step writes without a transaction (20 places update `app.users`; Stripe customer creation can race, noted in `lib/stripeCustomer.ts`). Claude (W5) can audit this.
- What survives a restart or Neon cold start: not tested.

### Data persistence audit (31 Dec 2026, reading the code and the Neon settings; nothing run against production)

What is solid:
- **Stripe webhook** (`app/api/stripe/webhook/route.ts`): only signed messages count; the plan is re-read from Stripe on every event instead of trusting the message, so a late or repeated event cannot overwrite a newer plan (repeat-safe, no lost update). A failed call returns an error so Stripe retries.
- **One Stripe customer per account** (`lib/stripeCustomer.ts`): parallel clicks on one server share one creation, and the stored customer is re-read and the first writer wins.
- Many writes are repeat-safe (`ON CONFLICT` in 30 files) and database setup is repeat-safe (`create table if not exists`, 27 files).
- Neon keeps 7 days of restore history (read from the project settings).

Gaps, each with who can remove it:
1. **Two servers can still create a Stripe customer at the same instant**; the loser's customer stays unused in Stripe (the file says so). Not a data loss. Fix: send a Stripe idempotency key (for example one per account) with the create call. This is a payments file (RED class in `CLAUDE.md`), so it needs Livio's exact-SHA GO as a separate small PR with a test. Effort small, risk low-medium. Not done here.
2. **Restore proof is 15 days old** (16 Dec 2026) and the OneDrive Monday backup was not checked (outside this repository). Fix: a hand-started `backup.yml` run (runner cost, needs Livio's go) and a look at the central backup status (Livio or the session that owns lm-op-model).
3. **Cold start and restart**: the connection setup (`lib/accounts.ts`) has an idle timeout of 20 s and no retry on a first failed connect. Whether the first request after Neon wakes from sleep fails was not tested, so it stays unmeasured. Fix: a short read-only test against a Neon branch (needs a wake, which the cost rules limit) or reading the production error log for connection errors after quiet periods.
4. **Multi-step writes without a transaction**: 17 files use transactions; I did not review every other multi-step write, so this is not measured. W5 owns that audit.
5. **Restore proof contents**: the test compares row counts only, not the values or the links, so a restore that gets the counts right but damages a column would pass. Fix: add a checksum of a few key tables to the test (a workflow change, RED; Livio's GO).
