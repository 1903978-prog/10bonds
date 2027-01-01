# Database safety rules and issuers table: your yes or no (01 Jan 2027)

Source: `docs/schema-review-31-dec-2026.md` (items 4b, 4d) and `docs/ontology-31-dec-2026.md`. Items 1 to 3 are written and switched OFF in `lib/dbConstraints.ts`: releasing this code changes nothing in the database. Answer each line yes or no.

| # | Yes or no? | What it protects | Risk | Undo |
|---|---|---|---|---|
| 1 | Limit the research queue status to 4 known words | A bug cannot leave a job in a state that no screen or worker picks up | Low. A future new status is refused until the list is updated | Flag off, release, then the DROP below |
| 2 | Limit the subscription status to Stripe's words | A bug cannot store a misspelled status on a paying account | Medium. If Stripe adds a new status, that customer's plan update fails (Stripe retries) until we add the word | Flag off, release, then the DROP below |
| 3 | Add a lookup index on the weekly price history by week | The 52-week price high stops reading the whole table each time | Low. About 1 to 2 MB; built without blocking readers or writers | Flag off, release, then the DROP below |

Recommendation: 1 yes, 3 yes, 2 optional (the review says optional; the payment path is the one place where a refusal hurts a customer).

## For the session that carries out a yes

Flags, in `lib/dbConstraints.ts`: 1 `ENABLE_JOB_STATUS_CHECK`, 2 `ENABLE_SUBSCRIPTION_STATUS_CHECK`, 3 `ENABLE_BOND_PRICE_WEEKS_WEEK_INDEX`. Set to `true`, record the decision in `docs/decisions.md`, run `npm run schema:update` on a throw-away Postgres, and update the "switched off" test in `lib/dbConstraints.test.ts`. The change is a database migration on account and payment data: treat it as RED, through the usual gate, with a fresh backup.

Allowed values, taken from the code that writes them:
- `app.credit_research_jobs.status` (`lib/creditResearchDb.ts`): `queued`, `processing`, `done`, `failed`.
- `app.users.subscription_status` (`applySubscription` in `lib/accounts.ts`, value from `readSubscription` in `lib/stripe.ts`): `incomplete`, `incomplete_expired`, `trialing`, `active`, `past_due`, `canceled`, `unpaid`, `paused` (Stripe's list, from memory of Stripe's documentation, not re-checked) and `unknown` (code fallback); empty (NULL) stays allowed.

Start-up adds rules 1 and 2 as NOT VALID (new and changed rows only). Note that an old row with another value would then fail on its next update, so check first:

```sql
select status, count(*) from app.credit_research_jobs group by 1;
select subscription_status, count(*) from app.users group by 1;
```

Validate afterwards, as a separate approved step:

```sql
alter table app.credit_research_jobs validate constraint credit_research_jobs_status_check;
alter table app.users validate constraint users_subscription_status_check;
```

Undo (only after the flag is off and released, otherwise the next start adds it again):

```sql
alter table app.credit_research_jobs drop constraint if exists credit_research_jobs_status_check;
alter table app.users drop constraint if exists users_subscription_status_check;
drop index concurrently if exists app.bond_price_weeks_week_idx;
```

If the index build is interrupted it stays "invalid" (a log line says so): run the DROP and restart.

## 4. TABLE-GATE proposal: a table of issuers (nothing is built)

**Yes or no: may we add a table called `issuers`?**

- **What it will hold:** one row per company or government that issues bonds: its name, its official identifier (LEI, when known), its parent company, its sector and its country.
- **Why:** today an issuer is only a typed name. In production (31 Dec 2026) the same issuer appears under different spellings in 11 groups, and none of 16,176 bonds has an LEI.
- **Closest existing table and why it cannot do it:** `credit_reference_cases` has an LEI and an issuer name, but holds only a few checked example bonds, one row per bond, not per issuer; a category column would not change that. `public_bonds` repeats the name on every bond and belongs to another app, which overwrites it.
- **What it links to:** itself (parent company). Each bond would point to its issuer through a new column on the bond code list (`bond_codes`, one row per ISIN). Sector and country would need closed lists (`sector_list`, `country_list`): those are two more tables and need their own yes.
- **SCHEMA-CHECKLIST:** a) one kind of data, one table: pass. b) no "one of several optional links": pass. c) real links: the bond and parent links pass; sector and country pass only with the two lists, so without them those two columns are left out. d) no stored copy of data held elsewhere: pass. e) no free text where an approved list exists: pass (only the name is free text). f) used by code: planned use is issuer pages and issuer grouping, replacing the list in `lib/issuerGroups.ts`. g) naming: `issuers`, plural: pass.
- **Not included:** filling the LEI is a data job in the other app (`lm-op-model`). Bonds without an ISIN code yet would have no issuer link until they get one.
- **Risk:** medium. Matching old spellings to one issuer can be wrong and changes how bonds are grouped, so the matching list is reviewed before use. **Effort:** several sessions. **Undo:** remove the link column and the table; the names on the bonds are untouched.

Recommendation: yes to `issuers`, and decide the two lists at the same time.
