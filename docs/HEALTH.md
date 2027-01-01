# Health endpoints: what each one proves (31 Dec 2026)

All are public, GET, JSON, `Cache-Control: no-store`. A failure never puts an error text, host name or stack trace in the answer; the reason goes to the server log only.

| Route | Cost | 200 means | Does NOT prove | Failure answer |
|---|---|---|---|---|
| `/api/health` | none (no database, no Neon wake-up) | the Node process is up and answering | the database, e-mail, Stripe, data | no answer / proxy 502 |
| `/api/ready` | none | the same, used by Fly for the blue-green join | that pages render or the database works (since 02 Dec 2026 it renders nothing) | no answer |
| `/api/health/version` | none | which commit (`RELEASE_SHA`) and approval id (`RELEASE_ID`) are live; read-meter summary | that the release is healthy | `unknown` when set another way |
| `/api/health/accounts` | 2 small queries (wakes Neon) | connection to the accounts database works and `app.users` can be read (`stage: ok`) | that every table exists or that sign-up works end to end | 503, stage `url`, `connect` or `tables` (Postgres code only in the log) |
| `/api/health/data` | 2 queries on the read-only bond copy | the bond copy is fresh, complete (columns, rows) and has no duplicate ISINs | that the lists built from it are right (see ranking) | 500 with the problems in words (counts only), 503 if unreadable |
| `/api/health/ranking` | heavy: about 18 s of CPU | for every horizon and rating level, a list at the slider maximum and two targets below it reaches its target, and no unrated bond is served | live prices; it checks the data the site serves, not the market | 500 with up to 20 failing cases, 503 if it could not run |
| `/api/health/email` | one Resend call at most per hour (cached) | key set, sender set, and (when known) the sender domain is verified | that a mail was delivered | 503 only if the status itself fails |
| `/api/health/billing` | Stripe calls (setup is cached) | key present, six prices, portal and webhook found or created | that a card payment works | 503 `setup failed`, `configured:false` when no key |

Notes
- `/api/health/ranking` is public and expensive, so since 31 Dec 2026 it runs once at a time and a repeat call within 60 s gets the last answer. A release check on a fresh process always gets a real run.
- Fly's own checks use only `/api/health` (every 30 s) and `/api/ready` (every 10 s). Neither touches the database, by owner decision (no wake-ups). So a broken database is found by the post-deploy steps in `deploy.yml` and the nightly live check, not by Fly.
- Tests: `lib/healthRoutes.test.ts` (no internal detail in any answer, one run at a time), `lib/apiContract.db.test.ts` (every route survives bad input).
