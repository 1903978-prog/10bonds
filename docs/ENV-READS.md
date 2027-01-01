# Environment variables read by the app (scan of 31 Dec 2026, report only)

Counts are places in app/, lib/, components/, middleware and instrumentation that read the variable (tests included for TEST_*). 41 files read `process.env` directly (count before the 01 Jan 2027 pass).

# Config module (01 Jan 2027, architecture round 2)
`lib/config.ts` is the one typed place for env reads of non-protected files. It has no imports (cannot join an import cycle), reads lazily (same moment as the old inline read), keeps every old default and never throws at import, so health routes always start. `requireConfig(name)` gives a clear error for a missing required value, `configProblems()` lists bad values without printing them.

Migrated (9 files, behaviour identical, proven by `lib/config.test.ts` env-matrix): `app/layout.tsx` and `lib/brokers/seo.ts`, `lib/seo/crawl.ts` (SITE_URL), `app/robots.ts` (CANONICAL_HOST), `lib/seo/crawl.ts` (SEO_CRAWL_BASE, PORT), `lib/frontierCache.ts` (NODE_ENV, ALLOW_LIVE_SOLVE), `lib/nightGuard.ts` (NIGHT_GUARD), `lib/readMeter.ts` (READ_METER_OFF), `lib/runManifest.ts` (GITHUB_SHA, FLY_IMAGE_REF), `lib/seo/assess.ts` (NODE_ENV).

Not migrated, on purpose: every file RED in `docs/delegation/policy.json` (middleware.ts, instrumentation.ts, lib/stripe.ts, lib/accounts.ts, lib/email*.ts, lib/welcomeEmail.ts, lib/weeklySend.ts, lib/outreach.ts, lib/session.ts, lib/secretBox.ts, lib/twoFactor.ts, lib/authResponse.ts, lib/csp.ts, lib/bonds.ts, lib/llmProvider.ts, lib/ownerExclusion.ts, lib/liveCheckAlert.ts, lib/unconfirmedPurge.ts, lib/secvalQuality.ts, lib/seo/{dailyTable,engines,geoReport,google,share}.ts, app/api/admin/**, app/api/auth/**, app/api/newsletter/**, app/api/seo/**, app/api/secval/**, app/api/health/version/route.ts: auth, money, e-mail, secrets or the release path); `lib/dbExportTables.ts` (already takes `env` as a parameter) and `lib/testSupport/*` (test helpers that write env on purpose). Workflows and release scripts are out of scope.

Open finding kept: SITE_URL (fly.dev default) and CANONICAL_HOST (10bonds.com default) are still two spellings of the site address; changing that changes output, so it is a separate decision.

Database: ACCOUNTS_DATABASE_URL (19), DATABASE_URL (5), TEST_ACCOUNTS_DATABASE_URL (tests only, 9), ALLOW_SAMPLE_DATA (2), READ_METER_OFF (1), UPDATE_SCHEMA (1, schema script), DROP_TABLE (1)
Sessions and access: SESSION_SECRET (5), ADMIN_EMAILS (3), WORKER_TOKEN (3), SECVAL_DBCHECK_TOKEN (1), NIGHT_GUARD (1)
E-mail: RESEND_API_KEY (14), EMAIL_FROM (10), EMAIL_REPLY_TO (3), OUTREACH_REPLY_TO (2)
Payments: STRIPE_SECRET_KEY (3), STRIPE_API_BASE (2, test stand-in only)
SEO and sharing: BING_WEBMASTER_API_KEY (5), PAGESPEED_API_KEY (2), INDEXNOW_KEY (2), GOOGLE_SERVICE_ACCOUNT_JSON (1), LINKEDIN_CLIENT_ID / _SECRET / _VERSION (2 each), X_API_KEY / _SECRET / X_ACCESS_TOKEN / _SECRET (1 each), SEO_CRAWL_BASE (1)
Site and release: SITE_URL (4), CANONICAL_HOST (2), RELEASE_SHA (2), RELEASE_ID (1), GITHUB_SHA / GITHUB_REF / GITHUB_ACTIONS (1 each), FLY_IMAGE_REF (1)
Runtime: NODE_ENV (12), NEXT_RUNTIME (1), PORT (1), PATH (2), NEXT_PUBLIC_X (1)
Local model and debugging: OLLAMA_MODEL (2), ALLOW_LIVE_SOLVE (1), SPEC_DEBUG (1)

Findings: SITE_URL has a default in `lib/email.ts` (`https://10bonds.fly.dev`) while CANONICAL_HOST is set by the deploy; two spellings of "the site address" should become one function. EMAIL_REPLY_TO and OUTREACH_REPLY_TO both set a reply address.

# Files nothing imports
Deleted on 01 Jan 2027 with the owner's earlier approval: `lib/irBrStore.ts`, `components/IrBrPills.tsx`, `components/brokers/WhereToTrade.tsx` (no importer in code, tests, scripts or workflows). The public `/api/ir-br` route they called is still in place.
