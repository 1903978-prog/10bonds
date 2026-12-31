# Database decision log

Every decision about the database design that the owner approved. A table's register entry (`lib/schemaRegister.ts`, field `approval`) names the decision that approved it; the map `docs/schema-map.md` lists the tables that have none. `lib/schemaGuard.test.ts` reads this file in CI: an entry counts as approved only when its "Approved by" line names Livio. Ids are never reused. Dates are written like 04 Dec 2026.

How to add an entry (TABLE-GATE): the next free id, the fields below, written only after the owner said yes. Never write an approval the owner did not give.

No decision is recorded yet that approves a table created before 04 Dec 2026. Those tables are listed in `docs/schema-map.md` under "Tables with no recorded approval"; the owner decides on each.

## DEC-0001: SCHEMA-CHECKLIST adopted
- Date: 04 Dec 2026
- Kind: rule
- Approved by: Livio, 04 Dec 2026, chat request
- Text: in `CLAUDE.md`, section SCHEMA-CHECKLIST. Every schema change (new table, new column, merge, split) must pass it. Guiding principle: merge tables only when they hold the same kind of data and point to the same lists or tables; rows that point to different lists stay in separate tables, because real database links matter more than the table count.

## DEC-0002: TABLE-GATE adopted
- Date: 04 Dec 2026
- Kind: rule
- Approved by: Livio, 04 Dec 2026, chat request
- Text: in `CLAUDE.md`, section TABLE-GATE. No new table (and no split, merge or drop of a table) without the owner's approval; the owner only answers yes or no.

## DEC-0003: SCHEMA-REVIEW adopted
- Date: 04 Dec 2026
- Kind: rule
- Approved by: Livio, 04 Dec 2026, chat request
- Text: in `CLAUDE.md`, section SCHEMA-REVIEW. Monthly, and after every tenth migration, a fresh session runs `scripts/schema-review.ts` and reports one plain-English list to the owner.

## DEC-0004: Starting list of reference columns without a database link
- Date: 04 Dec 2026
- Kind: allowlist
- Approved by: Livio, 04 Dec 2026, chat request (item 5: existing columns without a link go in an explicit list that can only shrink)
- Allowlist count: 45
- Allowlist sha256: 4b3804f3180d9afe2ace2e7889e82e809ef9ea53e76182ad2cb118c29a2762ae
- Text: the list is `FK_ALLOWLIST` in `lib/schemaGuard.test.ts`. No table, column or data was changed. The test fails when the list differs from the newest allowlist decision here. Making it shorter needs a new allowlist decision with the new count and hash. Making it longer needs a new allowlist decision with the line "Allowlist growth approved by: Livio, <date>, <how>".

## DEC-0005: Drop the leftover table bond_prices_daily
- Date: 10 Dec 2026
- Kind: drop
- Approved by: Livio, 10 Dec 2026, one-click answer in the project session ("Remove old table", approved in principle; the drop itself runs only through the production-change gate)
- Text: `app.bond_prices_daily` exists only in the production database. It is empty, no code reads or writes it now or in the repository's history, and it has no register entry. Daily prices live in `app.bond_daily_prices`. SCHEMA-CHECKLIST: (d) it would be a second copy of daily prices, (f) it has no code and no planned use, so it fails the checklist and goes. The drop is a destructive production change: it runs only with an APPROVED CHG row in `docs/livio-asks.md`, a fresh backup and restore test, and the `production-change` environment click (`scripts/prod-change-gate.mjs`). Until then the table stays; nothing else changes.

## DEC-0006: Shorten the list of reference columns without a database link (45 to 44)
- Date: 31 Dec 2026
- Kind: allowlist
- Allowlist count: 44
- Allowlist sha256: 22e02ff355ead53973f1a2cb20a42fee3a4c7902cdcacd0e131c51835c68a103
- Status: NOT YET APPROVED. The line "Approved by: ..." is deliberately missing, so the allowlist check in `lib/schemaGuard.test.ts` fails until the owner's one-click GO is recorded here by the coordinator. Nothing may be released before that.
- Text: `bes_bonds.bond_code` leaves `FK_ALLOWLIST` because it now has a real link to `bond_codes.bond_code` (`bes_bonds_bond_code_fkey`, added NOT VALID at start-up, validated by the approved repair step, with an index). Why it is safe: bond codes are permanent (never changed, reused or deleted), and the scoring run copies the code from `bond_codes` (null when none yet). No table was added, merged, split or dropped. No delete rule can fire (no action). The other 44 entries stay, each with its reason in `docs/fk-register.md`.

## DEC-0007: The tables that existed on 31 Dec 2026 are accepted as the starting schema
- Date: 31 Dec 2026
- Kind: rule
- Status: NOT YET RECORDED AS APPROVED. The line "Approved by: ..." is added only after the owner's one-click GO is verified by the coordinator.
- Text: the 82 tables built by the app's setup code on 31 Dec 2026 (the ones listed in `UNAPPROVED_LEGACY_TABLES` in `lib/schemaBaseline.ts`) are accepted as they are. This is a retroactive acceptance, not a review of each table, and it invents no earlier history. It adds no table and changes none. A NEW table still needs the owner's yes/no first (TABLE-GATE). The register entries of these tables name DEC-0007 as their approval.
