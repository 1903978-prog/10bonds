# Plan: drop `app.bond_prices_daily` (DEC-0005) — PLAN ONLY, NOT EXECUTED

Status: prepared 25 Dec 2026. Nothing was dropped or changed. Execution needs Livio's own exact-SHA one-click GO (relayed by the coordinator).

## Why
DEC-0005 (10 Dec 2026, approved in principle). The table is a leftover: empty, no code, a second copy of daily prices (SCHEMA-CHECKLIST d and f). Daily prices live in `app.bond_daily_prices`.

## Read-only check on production (25 Dec 2026, Neon `round-rain-83749143`, branch `br-red-dew-b2bqyt19`)
- Rows: 0. Size: 16 KB. Columns: as_of date, isin text, ytm real, price real.
- 4 constraints on the table itself (primary key and not-null checks; no foreign key in or out was found in the 10 Dec audit, `docs/fk-register.md` section on `bond_prices_daily`). Re-check at execution time.
- Views or rules depending on it: 0. Writes since the last statistics reset: 0.

## Code that still touches it
None in the repository (`grep -rn bond_prices_daily` finds only `docs/decisions.md`, `docs/fk-register.md`, `docs/livio-asks.md` and this plan). It has no register entry in `lib/schemaRegister.ts`, so `lib/schemaGuard.test.ts` ignores it today.
After the drop, edit the wording in `docs/fk-register.md` (counts 83 to 82 production tables) in the same docs-only PR as the closing note.

## Steps (all through the production-change gate, none by hand)
1. Add a new guarded workflow key and workflow (for example `drop-bond-prices-daily`) to `scripts/prod-change-gate.mjs` (`GUARDED`) with a workflow file that runs only `DROP TABLE app.bond_prices_daily` (no CASCADE, so it fails if anything depends on it) after re-checking: 0 rows, no dependents. This touches workflows and the gate = RED: its own PR and exact-SHA GO.
2. Print the code hash: `node scripts/prod-change-gate.mjs --workflow drop-bond-prices-daily --hash`.
3. Fresh backup and restore test, both under 26 h old, via the existing backup workflow (`.github/workflows/backup.yml`) and its restore test. Restore proof for this table: the backup holds its definition; restoring it re-creates an empty table. Save the run ids in the CHG row.
4. Add the CHG row below to `docs/livio-asks.md` section "Production change approvals" (RED file, needs Livio's GO card), status APPROVED only after his click.
5. Dispatch the workflow; Livio clicks the `production-change` environment for that run. The single-use claim blocks reruns.
6. Verify: `select to_regclass('app.bond_prices_daily')` returns null; `/api/health/version` and the site still work; table count in production = 82 and matches `docs/schema-map.md`.
7. Regenerate the schema map and commit if it changed: `npx vite-node -c vitest.config.ts scripts/schema-map.ts` (expected: no change, the table was never in the map). Run `npm test` (schemaGuard).

## Draft CHG row (do not add before approval)
| CHG-NNNN | Drop empty unused table app.bond_prices_daily (DEC-0005); no data lost (0 rows) | drop-bond-prices-daily | <hash from step 2> | 0 | Yes: re-create an empty table with the same 4 columns (as_of date, isin text, ytm real, price real, primary key (as_of, isin)) | Backup run <id>, restore test run <id>, both under 26 h | Re-create the table from the definition above | <Livio, date, one-click card> | PENDING |

## Risk
Very low: empty, unused, no dependents, `DROP` without CASCADE fails safely. Cost: one workflow run, no Neon extra branches.

_29 Dec 2026: the drop workflow is in PR 615; nothing is dropped until its own approval record, backup, production-change click and claim exist._
