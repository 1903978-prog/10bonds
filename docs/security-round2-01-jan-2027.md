# Security round 2 (01 Jan 2027, worker W24)

Scope: response headers, dependencies, input handling, rate limits, secrets. Read-only GETs of public pages only (one request per page type, no load). Class of this change: see the end. Score: see the end.

## Summary
| # | Finding | Severity | Class of the fix | Status |
|---|---|---|---|---|
| 1 | Five public data routes had no rate limit (`bonds/frontier`, `bonds/heat-map`, `bonds/caps`, `bonds/intro`, `ir-br`) | Low-Medium | AMBER (API routes) | **Fixed in this PR** (120 per minute per address, test added) |
| 2 | Shared-cache copies of public pages reuse one CSP nonce for up to 5 minutes | Low | RED (`middleware.ts`) | Proposed |
| 3 | HSTS has no `preload`; CSP has no `upgrade-insecure-requests`; Permissions-Policy short list | Info | RED (`next.config.mjs`, `lib/csp*`) | Proposed |
| 4 | `xlsx` 0.18.5: 2 advisories, no npm fix | Low in this app (admin-only upload) | RED (`package.json`) | Proposed |
| 5 | `next` 15.5.31 bundles `postcss` with 4 advisories (build-time only) | Low in this app | RED (`package.json`) | Proposed, wait for a 15.5.x patch |
| 6 | Unsubscribe link changes state on GET (mail scanners may trigger it) | Low | RED (`app/api/newsletter/**`) | Proposed |
| 7 | Cookie `tb_as_user` (admin "view as user" switch) is not `httpOnly` | Info | RED (`app/api/admin/**`) | Proposed |
| 8 | Rate limits are per machine, in memory | Info | design | Documented |

No secrets found in the repository or the last 200 commits. No SQL built from user text, no path traversal, no SSRF with user-supplied URLs, no open redirect, no unsanitised HTML sink fed by users.

## 1. Live headers (measured 01 Jan 2027 on https://10bonds.com)
Page types measured: `/`, `/it`, `/pricing`, `/about`, `/knowledge`, `/login`, `/account` (307 to `/login`), `/admin` (307 to `/login?next=%2Fadmin`), `/api/health/version`, `/sitemap.xml`, `/robots.txt`, `/embed/x` (404, headers only), `/bonds/DE000ACMA031` (404).

| Header | Result | Best practice |
|---|---|---|
| Content-Security-Policy | On every page and API answer. `default-src 'self'`, nonce + `strict-dynamic`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'` (`*` on `/embed/`). No `unsafe-inline` for scripts; `style-src 'unsafe-inline'` (needed by inlined CSS) | Strong. Missing only `upgrade-insecure-requests` |
| Strict-Transport-Security | `max-age=31536000; includeSubDomains` | Good. Add `preload` only after the owner confirms every subdomain is HTTPS-only |
| X-Frame-Options | `DENY` (absent on `/embed/`, by design; CSP frame-ancestors covers it) | Good |
| Referrer-Policy | `strict-origin-when-cross-origin` | Good |
| Permissions-Policy | camera, microphone, geolocation, payment, usb, interest-cohort off | Good. Could add `accelerometer=(), gyroscope=(), magnetometer=(), bluetooth=(), serial=(), display-capture=()` |
| COOP / COEP / CORP | `same-origin` / `require-corp` / `same-origin` (`cross-origin` on `/embed/`) | Strong (above typical) |
| X-Content-Type-Options | `nosniff` | Good |
| Cache-Control, authenticated and API | `/login`, `/account`, `/admin` redirects: `private, no-cache, no-store, max-age=0, must-revalidate`. `/api/health/version`: `no-store`. Cross-site POST refusal: `no-store` | Good |
| Cache-Control, signed-out pages | `public, max-age=0, s-maxage=300, stale-while-revalidate=600` only for cookie-less, query-less public pages | Correct; see finding 2 |
| Server / X-Powered-By | neither shown (`poweredByHeader: false`) | Good |
| Cookies (code review; none set on public pages) | Session: `httpOnly`, `secure` (production), `sameSite=lax`, `path=/`. 2FA cookie the same. LinkedIn state cookie: httpOnly, secure, lax, path-scoped | Good, except finding 7 |

`next.config.mjs`, `middleware.ts` and `lib/csp*` are RED in `docs/delegation/policy.json`, so nothing was changed there. Proposals follow.

**Finding 2, nonce reuse in the shared cache (Low).** `middleware.ts` gives signed-out public pages `s-maxage=300`. A cached copy carries one nonce for all visitors for up to 5 minutes. An attacker who finds an HTML injection could read that nonce from the same cached page and reuse it. Exploitability here is low: no reflected user text reaches those pages and guide HTML is sanitised (section 3). The owner chose this trade-off on 30 Oct 2026 for speed. Fix if wanted: keep the cache but drop `strict-dynamic` nonce reliance by hashing the three inline scripts (`THEME_INIT`, `COOKIE_BAR_SPACE`, `HYDRATION_REPORT`) in the CSP; or serve cached pages without nonce and with hashes. RED, needs Livio's exact-SHA GO.

**Finding 3, header tightening (Info).** In `next.config.mjs` add `preload` to HSTS (after confirming subdomains), and the extra Permissions-Policy features above. In `lib/csp.ts` add `"upgrade-insecure-requests"`. RED.

## 2. Dependencies (`npm audit --omit=dev`, 01 Jan 2027: 4 advisories, 2 high, 2 moderate)
| Package | Advisory | Exploitable in THIS app? | Safe path |
|---|---|---|---|
| `next` 15.5.31 (via its own `postcss` copy, `<=8.5.22`) | Four PostCSS advisories: unescaped `</style>` in stringify output, and `sourceMappingURL` reads of `.map` files | No. They need PostCSS to process attacker-supplied CSS. It only runs at build time on our own CSS; no user CSS is processed on the server | `npm audit fix --force` proposes next 16.5.3 (a major): do not. Wait for a 15.5.x release with the patched PostCSS, or add an npm `overrides` for `postcss` (RED: `package.json`) |
| `semver` 7.0-7.8.5 | ReDoS in range parsing | No. Only tool-internal, never fed user input | `npm audit fix` (lockfile only, RED file) |
| `xlsx` `^0.18.5` | Prototype pollution and ReDoS in SheetJS; no npm fix (SheetJS publishes fixed versions only on its own CDN) | Low. The only use is `lib/bondImportParse.ts`, reached from `app/api/admin/bond-import/route.ts`: admin-only (`isAdmin` and `adminState === "ok"`), 8 MB cap, file comes from the owner. An attacker would need an admin session first | Option A: keep, accepted risk (owner-only input). Option B: replace the parser with the fixed SheetJS 0.20.x tarball from the vendor CDN. Not done: changes the package source, RED file, and the host is not in our network allow-list |

## 3. Input handling (non-RED and RED routes read, no RED file changed)
- **SQL.** Only one template-literal SQL in `lib/`: `lib/dbExportTables.ts:26`, and it uses the `sql()` identifier helper for columns and table names that come from a fixed list, not from users. No string concatenation into SELECT/INSERT/UPDATE/DELETE anywhere. Result: no finding.
- **Path traversal.** No route reads a file from a user-supplied path. The only `readFile`/`path.join` uses are in build-time schema tooling and the solver worker path. No finding.
- **SSRF.** Every server-side `fetch` targets a fixed host (Resend, Stripe, Google, Bing, LinkedIn, IndexNow, OpenAI, Anthropic, ECB, US Treasury). `lib/seo/crawl.ts:72` follows redirects manually against the site's own base (`SEO_CRAWL_BASE` from the environment) and is triggered only by the signed weekly call. No user-supplied URL is fetched. No finding.
- **Open redirects.** `lib/safeNext.ts` accepts only same-origin paths, rejects control characters and backslashes, and is used by the login form. `app/api/auth/confirm/route.ts:12` redirects to `siteUrl()` only. `app/api/admin/download/code/route.ts:11` redirects to GitHub with a SHA checked by regex. No finding.
- **XSS sinks.** `dangerouslySetInnerHTML` in 12 places: the three theme scripts carry the nonce and are constants; JSON-LD in `components/seo/Seo.tsx:12` and `components/brokers/Pages.tsx:40` escapes `<`; guide and landing HTML runs through `sanitizeHtml` (`lib/seo/sanitize.ts`: allow-list of tags, no scripts/styles/handlers, links limited to site paths, http(s), mailto) before every render in `[lang]/[section]/[slug]/page.tsx` (lines 208/210, and 239/241 get `lead`/`rest` that come from `sanitizeHtml` at line 232) and `knowledge/[slug]/page.tsx:158`. No finding; the sanitiser is a hand-written parser, so an occasional review against new payloads is advisable (note for the next round).
- **Admin downloads.** `api/admin/download/db` and `.../code` return 404 unless `canDownload()` passes; the DB export allows one run at a time and stops after 20 minutes. No finding.
- **Other.** Unsubscribe (finding 6): the token is signed, so it cannot be guessed, but a GET from a mail scanner will unsubscribe the reader. RFC 8058 POST is supported. Fix: GET shows a confirm button, POST performs it. RED (`app/api/newsletter/**`).

## 4. Rate limits
The limiter (`lib/rateLimit.ts`) is in memory on one machine, keyed on the client address (IPv6 by /64). With more than one Fly machine each keeps its own counters, so the effective limit is the limit times the machine count (finding 8, acceptable at present).

Routes with a limit (23): `auth/*` (login, signup, forgot, reset, resend-confirmation, 2fa), `admin/2fa`, `admin/gpt-calc`, `admin/download/db`, `bonds/curve`, `slider`, `loss-curve`, `why`, `credit-ratings`, `count`, `events`, `corrections`, `consent`, `slider-snapshot`, `pro/request`, `pro/replace`, `billing/cancel`, `checkout`, `change`, `codes/redeem`.

Routes with no limiter (100 of 123), by exposure:
- **Public, unauthenticated, database or compute backed:** `bonds/frontier`, `bonds/heat-map`, `bonds/caps`, `bonds/intro`, `ir-br`: **fixed in this PR**. Still open (RED or other-owner files): `bonds/card`, `bonds/lookup` (plan-gated), `benchmark` GET, `data-status`, `ready`, `search-quota`, `auth/challenge`, `auth/me`, `newsletter/unsubscribe`.
- **Signed by HMAC, machine callers:** `seo/daily`, `seo/weekly`, `admin/live-check-alert`, `credit-worker/*`, `stripe/webhook` (signature checked). A limit adds little.
- **Health:** `health/*`. Cheap, intentionally open.
- **Admin only (about 50 routes under `admin/*`, plus `account/*`, `billing/portal`):** behind session and 2FA, no limit. Acceptable; the login routes are limited.
- **Page routes** (server-rendered pages) have no limiter at all; that is a Fly/edge decision, not an app one.

## 5. Secrets hygiene
Searched the working tree and `git log -200 -p` for Stripe (`sk_live`, `sk_test_`, `whsec_`), Resend, AWS, GitHub, Google, Anthropic/OpenAI key shapes, Neon `npg_` tokens, private key blocks and `postgres://user:password@` URLs. Every hit is a test fixture or a local stand-in:
- `lib/pgUrl.test.ts`, `lib/accountsUrlScript.test.ts` (invented database URLs with made-up passwords),
- `lib/stripe*.test.ts`, `scripts/stripe-mock.mjs`, `scripts/e2e-*.mjs` (`whsec_test`, `sk_test_local`, local mock only),
- `.github/workflows/backup.yml` (password of a throwaway local restore-test database).
No real key found; values are not printed here. Not verified: GitHub secret scanning status, the Fly secrets list and repository settings (no access).

## Score: cybersecurity 8 / 10
Evidence for: strict nonce CSP and full header set measured live; CSRF origin guard (W7, PR 629) answers 403 to a cross-site POST (measured); cookies httpOnly/secure/lax; sanitiser on every HTML sink; no injection, SSRF, traversal or open redirect found by code review; no real secrets in 200 commits; login, signup and reset limited. Held back: items 2-7 open (RED, need Livio's GO); rate limits per machine only; two high npm advisories without a fix (low exploitability); no authenticated test, no penetration test and no check of Fly/GitHub settings, so those parts are unmeasured and capped at 7. Before this PR the same review scored 7.5 (five public data routes unlimited).

## Class of this change
Files: five `app/api/bonds/*` and `app/api/ir-br` routes, new `lib/publicApiLimit.ts` + test, this document. `app/api/bonds/curve`, `card`, `slider`, `loss-curve` are RED and untouched. The five routes changed are not listed RED: **AMBER** (API routes; no migration, no database change; rollback is reverting the commit).
