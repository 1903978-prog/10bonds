# Observability: what to look at when something breaks (01 Jan 2027)

Short version: **Fly logs first, then the health pages, then the admin.** All commands are read-only.

## What exists today
| Need | Where | Notes |
|---|---|---|
| Server log | `fly logs -a 10bonds` | One JSON line per event from `lib/logger.ts` (`{"t","level","event",...}`); older code still prints plain `console.error("[tag] ...")`. |
| Which release is live | https://10bonds.com/api/health/version | `sha` + `approval`; `unknown` means it was not released through the gate. |
| Process up | https://10bonds.com/api/health , https://10bonds.com/api/ready | No database. Fly checks only these. |
| Accounts database | https://10bonds.com/api/health/accounts | 503 with `stage` = `url`, `connect` or `tables`. |
| Bond data fresh/complete | https://10bonds.com/api/health/data | 500 lists problems as counts. |
| Ranking sane | https://10bonds.com/api/health/ranking | Heavy (about 18 s); do not poll. |
| E-mail / Stripe | https://10bonds.com/api/health/email , https://10bonds.com/api/health/billing | See `docs/HEALTH.md`. |
| DB read volume and biggest queries | https://10bonds.com/api/health/version?reads=1 (admin signed in) | `lib/readMeter.ts`. |
| Page crashes | Visitors see `app/error.tsx` / `app/global-error.tsx` (no error text); the digest is in `fly logs`. | |

## Alerts that exist (and what they do NOT cover)
- **Daily data watch** (`.github/workflows/data-watch.yml`, 07:30 UTC): calls `/api/health/data` and `/api/health/ranking`; a red run makes GitHub e-mail the repo owner.
- **Nightly live check** (`nightly-live-check.yml`): runs after a successful deploy or rollback (no timer of its own, see `docs/OPERATIONS.md`); on failure the app e-mails the first ADMIN_EMAILS address once.
- Fly: `/api/health` every 30 s, `/api/ready` every 10 s. Neither reads the database.
- **Gaps:** no alert if the database is down between deploys (only the daily data watch notices data problems); no alert on 5xx rate; no uptime monitor outside Fly; request ids only exist on routes that use `lib/apiError.ts`.

## When X breaks
1. **Site shows "Something went wrong"**: `fly logs -a 10bonds | grep -E '"level":"error"|\[global\]|\[error\]'`, then note the `digest` value shown in the line. Check https://10bonds.com/api/health/version to see if a deploy just happened; if yes, follow the rollback runbook in `docs/OPERATIONS.md` (rollback workflow, Livio's gate).
2. **Pages load but lists are empty or stale**: open https://10bonds.com/api/health/data. Then `fly logs -a 10bonds | grep slow_query`.
3. **Login or sign-up fails**: https://10bonds.com/api/health/accounts; the `stage` tells if it is the URL, the connection or the tables. Postgres code is only in the log.
4. **Site is slow**: turn on slow-query lines (below) and look at `?reads=1` on the version page for the biggest reads.
5. **A user reports an API error**: ask for the `requestId` in the answer (routes using `apiError`), then `fly logs -a 10bonds | grep <requestId>`.
6. **E-mail not arriving**: https://10bonds.com/api/health/email.

## Log settings (environment variables, none secret)
- `LOG_LEVEL` = `debug` | `info` (default) | `warn` | `error`. Set in `fly.toml` `[env]`; a change needs a restart, so it goes through the normal release path.
- `SLOW_QUERY_MS` = threshold in milliseconds for the `slow_query` warning (`lib/readMeter.ts`). **Unset or 0 = off (default, no noise).** Suggested when investigating: 800. The line carries the fixed query text and duration only, never parameter values. The read meter must be on (`READ_METER_OFF` not `1`).

## API error shape
New and changed routes use `apiError(message, status, { req, cause })` from `lib/apiError.ts`:
`{ "error": "Could not save.", "requestId": "9f3c0a51d2e84b17" }` plus header `x-request-id`. The cause (stack, SQL, host) is logged with the same id and never returned. `error` stays a plain sentence so existing clients keep working. Old routes are not rewritten; most use `{ error: "..." }` without an id (about 270 call sites).

## Proposals for files I may not change (RED: admin, auth, workflows, release)
1. `app/api/admin/seo/history/route.ts`, `bond-import`, `bund-benchmark`, `discount-codes`: return `e.message` to the admin. Admin-only, but use `apiError` with the message kept in the log.
2. `middleware.ts`: stamp `x-request-id` on every response so every page and API call is traceable (auth-adjacent, needs Livio's GO).
3. Alert on database outage: a small scheduled check of `/api/health/accounts` with the existing e-mail path. Needs a workflow (RED) and conflicts with the no-wake-up rule; Livio's decision.
4. Log `fly logs` retention is short; a log drain would be a new paid service (not done).
