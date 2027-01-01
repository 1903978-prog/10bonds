# Rebuild 10BONDS from zero

Plain-language checklist. Names only, never secret values. Keep the actual values in a password manager.

> Backups go only to OneDrive, folder `CLAUDE WEEKLY B-UP` (owner rule, 29 Dec 2026). Dropbox is discontinued.

## 1. What is backed up (OneDrive folder `CLAUDE WEEKLY B-UP`)
- Every Monday the central lm-op-model job backs up the accounts database (schema `app`): users and password hashes, plans,
  Stripe links, codes, settings, search usage, stats, saved/shortlisted data, SEO history, Gemini results, broker data.
  Its last validated run is `centralBackup.apps.10bonds` on the lm-op-model status page (`lib/centralBackup.ts`).
- The file names and format of that copy, and whether it also holds the code, are defined in lm-op-model, not in this
  repository: check there. The code is also on GitHub.
- `.github/workflows/backup.yml` is a manual restore test only and keeps no file.

NOT in any backup: secrets, accounts at outside services, the domain, and the bond data (see 4).

## 2. Accounts and services needed
| Service | Used for | Notes |
|---|---|---|
| GitHub (`1903978-prog/10bonds`) | code, automatic checks, deploy, nightly jobs | Actions secrets listed in 3 |
| Fly.io | runs the site: app `10bonds`, region `cdg` (Paris), 1 shared CPU, 1024 MB, always 1 machine on, health check `/api/health` (all in `fly.toml`) | needs a Fly token |
| Neon (Postgres) | one project, database `neondb`: schema `public` = bond data (`public_bonds`), schema `app` = accounts | logins `tenbonds_reader` (read only) and `tenbonds_app` (schema `app`); created with `db/setup.sql` |
| Stripe (SQUARE ONE OÜ, live) | payments, plans | webhook to `https://10bonds.com/api/stripe/webhook` |
| Resend | confirmation and other emails | sending domain must be verified |
| Google Gemini | bond text/ratings helper | free tier |
| Google Cloud service account | Search Console data | added as user in Search Console |
| Bing Webmaster, PageSpeed, Perplexity | SEO and AI-citation reports | API keys |
| OneDrive | backups (folder `CLAUDE WEEKLY B-UP`) | written by the central lm-op-model job, no secret in this repository |
| Domain `10bonds.com` + DNS | public address | points to Fly |
| LM op model (separate project) | fills the bond data | see 4 |

## 3. Secret names
GitHub Actions secrets (repo > Settings > Secrets and variables > Actions):
`ACCOUNTS_DATABASE_URL`, `DATABASE_URL`, `BACKUP_KEY`, `FLY_API_TOKEN`, `STRIPE_SECRET_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`,
`GEMINI_API_KEY`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `BING_WEBMASTER_API_KEY`, `PAGESPEED_API_KEY`, `PERPLEXITY_API_KEY`,
`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`,
`X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_TOKEN_SECRET`.

Fly secrets (`fly secrets set NAME=value -a 10bonds`; check the current list with `fly secrets list -a 10bonds`):
`DATABASE_URL`, `ACCOUNTS_DATABASE_URL`, `SESSION_SECRET` (never change it: everyone is signed out and admin two-factor breaks;
it is NOT in the database backup, so store it in your password manager), `STRIPE_SECRET_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`,
`ADMIN_EMAILS`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `GEMINI_API_KEY`, `BING_WEBMASTER_API_KEY`, `PAGESPEED_API_KEY`,
`PERPLEXITY_API_KEY`, `CANONICAL_HOST`/`SITE_URL` (if set), `INDEXNOW_KEY` (if set).
Other names the code can read are optional (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, LinkedIn, X).

## 4. What LM op model must supply
The bond data is not rebuilt from this repo. LM op model writes `public.public_bonds` into the Neon project every night
(`PUBLIC_EXPORT_DATABASE_URL` on its side). It must also fill the columns in `docs/handover/` (`lr_score`, dormant flag,
bond details, price history, USD ratings, coupon frequency) and read `app.refresh_requests` hourly
(`docs/handover/refresh-requests.md`). Without it the site starts but shows no or stale bonds. Back up LM op model separately.

## 5. Restore, in order
1. **Code**: clone `1903978-prog/10bonds` from GitHub. If GitHub is lost, use a local clone, or an older `10bonds-code-DATE.zip` /
   `10bonds-history-DATE.bundle` you already hold (`git clone 10bonds-history-DATE.bundle 10bonds`); push to a new GitHub repo.
2. **Neon**: create a project, run `db/setup.sql` (roles `tenbonds_reader`, `tenbonds_app`, schema `app`).
3. **Database**: get the latest Monday copy from OneDrive `CLAUDE WEEKLY B-UP` and restore it as lm-op-model describes. For an older
   `10bonds-accounts-db-DATE.dump.enc` file you already hold (use a copy of your link, never the old live database by mistake):
   `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass pass:'<BACKUP_KEY>' -in 10bonds-accounts-db-DATE.dump.enc -out app.dump`
   then `pg_restore --dbname='<new ACCOUNTS_DATABASE_URL>' --no-owner --no-privileges app.dump`.
4. **Bond data**: point LM op model at the new database and run its export.
5. **Secrets**: set the GitHub and Fly secrets from section 3.
6. **Fly**: `fly apps create 10bonds`, then push to `main` (deploy workflow) or `fly deploy`.
7. **Domain**: point `10bonds.com` (and `www`) at Fly (`fly certs add 10bonds.com`), update DNS.
8. **Stripe**: webhook `https://10bonds.com/api/stripe/webhook`; check `https://10bonds.com/api/health/billing` says live.
9. **Search Console / Bing**: re-add the service account, submit the sitemap.
10. **Lists**: run GitHub Actions > "Precompute frontiers" (rebuilds the saved portfolio lists), then "Landing snapshot" by hand.
11. Check `https://10bonds.com/api/health`, `/api/health/data`, sign in as admin.
