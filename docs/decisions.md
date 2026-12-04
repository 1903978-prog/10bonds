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
