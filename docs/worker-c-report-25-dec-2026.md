# Worker C quality run, 25 Dec 2026

Tested only on a local copy: throwaway Postgres, fake accounts, Stripe stand-in (test key), no e-mail. Production, real payments and real customers were never touched.

Run it again: `node scripts/e2e-roles.mjs` (needs the local site on :3311 and `scripts/stripe-mock.mjs`; see the header of the script).

## Findings

| # | What | Status |
|---|---|---|
| 1 | Buy button clicked fast: 8 Stripe customers and 8 checkout pages for one account | Fixed (checkout PR, payments = RED, needs Livio's GO) |
| 2 | 25 searches at once from a Free account recorded 15 against a limit of 10 | Fixed (search-allowance PR) |
| 3 | English "as of" line on the finder showed `3 Sept 2026` style dates | Fixed (date PR) |
| 4 | Login lockout: 10 wrong tries per account and address, 20 per account over all addresses, 30 tries per address. Memory only: a restart clears it (confirmed). Anyone can keep a known account locked out for 15 min with 20 wrong tries (no data leak, a nuisance). If Fly ever runs 2 machines the limits double | Not changed. Needs Livio's decision |
| 5 | Consent button pressed 10 times stores 10 identical consent rows | Not changed (log table, harmless; fix would touch evidence rows) |
| 6 | Health pages `/api/health/*` and `/api/credit-worker/status` are public (counts and on/off only, no personal data) | Not changed, by design |

## Passed

Role matrix (visitor, Free, Plus, Premium, Pro, admin, admin 2FA not entered, admin in "view as user"): every `/admin/*` page and `/api/admin/*` route refused for all non-admins (404/redirect, no data); gated bond APIs by plan; export holds only own data; forged cookie and borrowed 2FA cookie give nothing; admin is never charged; Pro checkout only for an approved professional; sign-up, sign-in, wrong password, forgot password (same answer for known and unknown address), sign-out (old cookie dead), double-click on sign-up and sign-in (one account), redeem code race (one winner), sign-up race (one account), no sideways scroll at 390 and 1400 px.

## Note on CI

The first CI run of this branch failed in `lib/setupLock.db.test.ts` ("releases the lock after setup", database lock still held by another session). This branch changes only scripts and this file, so it is an existing timing weakness of that test, not of this change; the other Worker C PRs ran the same database tests and one passed. Not edited here (existing tests are not changed to get green); Livio decides whether a separate fix is wanted.
