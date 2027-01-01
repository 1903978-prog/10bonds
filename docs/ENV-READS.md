# Environment variables read by the app (scan of 31 Dec 2026, report only)

Counts are places in app/, lib/, components/, middleware and instrumentation that read the variable (tests included for TEST_*). 41 files read `process.env` directly; there is no single config module yet. A module is a small safe next step only once each variable has one owner and a documented default; not done here (no behaviour change in this pass).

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
