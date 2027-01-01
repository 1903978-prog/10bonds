# Running 10BONDS

## Deploys
Every ready pull request that changes code runs `.github/workflows/ci.yml` (Checks); documentation-only pull requests skip it, except edits to `docs/livio-asks.md`, `docs/release-register.json` and `docs/delegation/**` (see the `paths` filter in `ci.yml`). Nothing deploys on a push or merge: `.github/workflows/deploy.yml` runs only when started by hand (Run workflow) with an approval id, after Livio's recorded exact-SHA GO (`scripts/release-gate.mjs`, `scripts/release-claim.mjs`). It does:
1. **test** (the same Checks): type check, lint (`npm run lint`), unit tests, the database design on a real Postgres
   (`docs/database-schema.txt`, see `docs/DATABASE.md`), a production build, and a browser check of the public pages at
   desktop and phone widths (`scripts/page-check.mjs`: loads, title, heading, no script errors, no sideways scrolling,
   no serious accessibility problems). A failure stops the deploy; the live site is untouched.
2. **deploy**: builds on Fly's remote builder and replaces the running app. The Fly tool is pinned (action commit and
   flyctl version in the workflow); change it on purpose only.
3. **checks**: site answers, accounts database, robot check, payments, bond list ranking. If any of them fails, the
   previous release is put back automatically (`scripts/fly-rollback.sh`) and the run stays red.

## Rollback (one click, or automatic)
Automatic: a deploy whose checks fail is rolled back by itself (see above).
By hand: GitHub > Actions > **Roll back to the previous release** > Run workflow.
It puts the image of the release before the current one back on Fly. Nothing is rebuilt and no data changes.
From a terminal instead: `flyctl releases -a 10bonds --image` then `flyctl deploy -a 10bonds --image <previous image>`.

## Backups
- Bond data: a read-only copy filled by lm-op-model; the source of truth is in lm-op-model, so it can be refilled from there.
- Policy (Livio, 16 Dec 2026): backups run Monday only, to OneDrive only, one attempt, no retries. The 10bonds database, including schema `app`, is backed up every Monday by the central lm-op-model backup (status: `centralBackup.apps.10bonds` there). The repository's own GitHub backup below has NO schedule since that date; it is a manual tool.
- Dropbox is discontinued (switched off 28 Oct 2026; rule of 29 Dec 2026: backups go only to OneDrive, folder `CLAUDE WEEKLY B-UP`). `scripts/dropbox-upload.mjs` uploads nothing and only prints that message; `lib/noDropbox.test.ts` fails if code calls Dropbox again.
- Accounts database (schema `app`: accounts, plans, codes, Pro requests, stats, guides, broker data):
  - **Manual restore test** (`.github/workflows/backup.yml`, run by hand only): dumps schema `app`, encrypts it, restores it into an
    empty Postgres and compares every table's row count and content checksum with the live one (same snapshot as the dump) and counts
    orphan rows on every foreign key (`scripts/backup-check.mjs`). It keeps **no file**: nothing is uploaded to GitHub
    (30 Dec 2026). The kept copies are the Monday OneDrive backup and Neon's restore history below; before a risky change use Neon's
    history (note the time first) to go back.
    A green run is a restore TEST, not a kept backup: the production-change guards and the 24-hour check still read it, so a change
    that relies on them must write down the Neon restore time (within 7 days) as its way back.
  - **To restore** an older encrypted `accounts-*.dump.enc` file you already hold:
    `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass pass:'<key>' -in accounts-YYYY-MM-DD.dump.enc -out app.dump`
    then `pg_restore --dbname='<target link>' --no-owner --no-privileges app.dump` (never straight over the live database without a copy).
  - Neon also keeps its own restore history (point-in-time restore): 7 days since 21 Dec 2026 (Livio, one-click "Yes extend to 7 days"; was 1 day). Neon console > Branches > Restore.
- The admin's two-factor key is stored encrypted with a key derived from `SESSION_SECRET` (Fly secret), so a backup
  alone does not reveal it. Do not change `SESSION_SECRET`: everyone would be signed out and the admin would need a
  backup code to sign in and set two-factor up again.
- Admin page, **Download DB**: a one-off data copy (one CSV per table) without passwords, two-step codes, access tokens, secret settings and promo codes. It is not a restore file and does not replace a backup. **Download code** gives the zip of the running commit.

## Data watch
`.github/workflows/data-watch.yml` runs every morning (07:30 UTC) and reads `/api/health/data` and
`/api/health/ranking`. It goes red (GitHub e-mails the owner) when the newest yield is more than 8 days old (the
weekly Monday copy from lm-op-model stopped; `STALE_ALERT_DAYS` in `lib/dataHealth.ts`), a column the site reads disappeared, the table is empty or an ISIN appears
twice. Visitors see a yellow "these yields are N days old" note above the results in the same case (never within the normal weekly cycle).

## Limits that protect the site
- Login: 10 tries per 15 minutes per address and per email.
- Bond search and curve: 240 requests a minute per address.
- Errors on pages show a friendly page with Try again; details go to the server log only.

## Weekly schedule only (owner mandate, 02 Dec 2026)

Schedules: the heavy weekly run `.github/workflows/weekly-monday.yml`, Monday 08:00 Asia/Bangkok (= 01:00 UTC): Bund + US curves, Efficient Database, Bond Efficiency, Portfolio Efficiency, then the newsletter (the newsletter still obeys its admin switch). Daily: the data watch (07:30 UTC) (the backup has no schedule since 16 Dec 2026). No other workflow has a `schedule` trigger; `nightly-live-check.yml` also starts after a successful deploy or rollback (`workflow_run`, REL-0031) (`lib/weeklySchedule.test.ts`). Every other job is run by hand: GitHub Actions tab, pick the workflow, "Run workflow" (ai-citations, lighthouse, link-crawl, seo-daily, seo-weekly, seo-after-deploy, and each weekly job on its own). The web server has no timer and no start-up database read (`instrumentation-node.ts`; `warmNow()` runs the old warm-up by hand). `/api/health` and `/api/ready` never touch the database. The Stripe webhook is open 24/7. Other automatic callers (credit worker, SEO, newsletter, live-check alert) answer 503 + Retry-After from 00:00 to 08:00 Bangkok (`lib/nightGuard.ts`; `NIGHT_GUARD=off` is the emergency switch). Admin pages no longer poll; reload to refresh.
