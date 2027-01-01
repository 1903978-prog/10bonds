# Browser acceptance of 10BONDS, 01 Jan 2027

Worker W12, independent, evidence-based. Nothing in code, workflows, release files, variables or production data was changed by this work. This file is the only change.

**Read this first**

- **Livio's Chrome results from 31 Dec 2026 were not available.** Searched `docs/` (only `docs/livio-asks.md` and `docs/security-review-w7-31-dec-2026.md` mention 31 Dec, neither holds browser results) and issues #517, #544, #567 (one comment since 29 Dec: the coordinator's dashboard of 01 Jan 2027, no browser results). Everything below was tested fresh.
- **Live target (A):** https://10bonds.com, anonymous, read-only GETs and non-mutating clicks. Live commit at test time: `2b2f1bd6e2a9f49c75c8d24f0b25fcddd7bcae4b`, approval `REL-0059` (`/api/health/version`). Bond copy as of `2026-12-22T01:34:22Z`.
- **Local target (B):** production build (`npm run build`, exit 0) of `origin/main` `2e804ec`, run on 127.0.0.1:3311 with disposable Postgres 16 under `/var/tmp/pg` (port 5433), Stripe stand-in `scripts/stripe-mock.mjs`, no real keys, no e-mail. The local bond data is the 52 invented sample bonds, and the engine has **no computed lists** (log: `[coherent] build failed: This list is not prepared yet`). So anything that needs a real top-10 list, ISINs of ranked bonds or real prices was tested on LIVE only, and the signed-in variants of it are NOT TESTED.
- Method: Playwright 1.5x + Chromium (pre-installed) for layout, console, network, keyboard, timing; `curl` for HTTP and crawling. Lighthouse was **not** run (not installed); timings below come from the browser's own Performance API (LCP, CLS, transfer).
- Screenshots are in the session scratchpad (`/tmp/claude-0/s/433361263018/scratchpad/shots/`) and are not part of the repository; the ones that prove a failure are described in the defect list.

## Result counts

| Status | Count |
|---|---|
| PASS | 32 |
| FAIL | 12 |
| NOT TESTED | 9 |

53 workflow rows (A1 to A35, B1 to B18). Each row counts once; where a flow works but has a defect, the defect has its own FAIL row.

## A. LIVE site (anonymous)

| # | Workflow | Expected | Observed (evidence) | Status | Sev |
|---|---|---|---|---|---|
| A1 | Pages load | 200, no server errors | 27 pages x 3 widths: all 200 (404 only on the deliberate bad URL). `/finder` and `/en` are 404 (not routes); `/price-drops`, `/risk-assessment`, `/bond-card` are 404 for visitors (admin-only by design, see roles log). `/methodology` 307 to `/selection-methodology` | PASS | |
| A2 | Home, choose horizon + risk, "Show 10 bonds" | A 10-bond model portfolio | Click, then a "Before you explore" disclaimer modal (must press "I understand"), then 10 rows: 5.17% average return, 0.91% expected loss, 4.2 yrs, 2,124 EUR bonds searched. Names masked ("Xxxxxx Group") and ISINs locked for visitors by design | PASS | |
| A3 | Finder list vs API | UI equals API | UI 6.56 / 6.51 / 6.06 / 6.01 / 4.68 ... vs `/api/bonds?...` 6.558 / 6.5139 / 6.0643 / 6.0105 / 4.6763; durations and risk classes equal; summary 5.16865 = 5.17% | PASS | |
| A4 | Empty result in the Finder | Clear "no portfolio" state | Could not be produced on live with normal inputs (every normal setting returns 10). Seen on LOCAL, see B9 | NOT TESTED (live) | |
| A5 | Absurd input to the search API (`/api/bonds`) | 4xx or a clean answer | `duration=-5` and `duration=abc` give 403 "Picking an exact year is included in Plus"; `ytm=9999`, `currency=XXX`, SQL text in `size` give 200 with normal rows; **`duration=1e9` gives 202 `{"pending":true}` every time (tried 3 times over 12 s)**, never a 4xx | FAIL | Low (D12) |
| A6 | ISIN search as visitor | Explain the gate | `/isin-search`: input is disabled, button "Upgrade to search" | PASS | |
| A7 | ISIN search valid / invalid / unknown / lower-case / spaces | Right message for each | Needs a Plus session on live: NOT TESTED on live. Done locally, see B5 | NOT TESTED (live) | |
| A8 | Bond page, valid ISIN (`AT0000A2CQD2`, `US278865BS86`) | Facts, dated data | 200, one h1, canonical = self, JSON-LD (BreadcrumbList + FinancialProduct), "Data as of 22 Dec 2026", maturity "20 Feb 2030", yield/rank gated ("See plans"), no console errors | PASS | |
| A9 | Bond page lower-case / invalid / unknown | Redirect / 404 | `/bonds/us912810tw83` 308 to upper case; `/bonds/XS0000000000` 404 | PASS | |
| A10 | Pricing page, checkout button (anonymous) | Stop before payment, show target | Free: `/signup`. Plus "Subscribe": `https://10bonds.com/signup?next=%2Fpricing%3Fbuy%3Dplus`; Premium: `...buy%3Dpremium`; Pro "Subscribe": `/pro`. No request went to Stripe. Prices: Plus EUR 9, Premium EUR 19 per month | PASS | |
| A11 | Redirect target host of the real Stripe checkout | A Stripe host | Cannot be reached without a signed-in real session and a real Stripe key | NOT TESTED | |
| A12 | Login with wrong password (one attempt, made-up account) | Neutral error | "Email, username or password is not correct." (same text for unknown accounts, no enumeration) | PASS | |
| A13 | Sign-up form validation (no submit) | Client rules | Submit disabled until the terms box is ticked; e-mail type check; password min 8 characters. Server path not exercised on live (would write) | PASS | |
| A14 | Forgot / reset password pages | Render | Both render. `/reset-password` without a token shows the normal new-password form (the error appears only after submitting, see B4) | PASS | Low (D14) |
| A15 | 404 page | 404 status, way back | Status 404, "Page not found", link "Find bonds", header and footer intact | PASS | |
| A16 | `/how-we-calculate`, `/selection-methodology`, `/ranking-methodology` | Load, dated | All 200, "Last price update 22 Dec 2026, 02:31 (Rome time)". Wording issue: see A31 | PASS | |
| A17 | Guides in EN / IT / FR / DE | Switch, hreflang, canonical | Crawled all 255 URLs in `sitemap.xml` (56 EN, 68 IT, 64 FR, 67 DE): **all 200, one h1, canonical = own URL, hreflang return links complete (0 problems)**, no `fly.dev` in HTML. UI switch on `/knowledge/bond-duration` reaches `/it/guide/...`, `/fr/guides/...`, `/de/ratgeber/...` with correct `lang` and canonical. 11 non-language pages (pricing, terms, widget...) correctly have no hreflang | PASS | |
| A18 | `sitemap.xml` | Valid, fast | Valid, 255 URLs, 157 with `lastmod`. First (cold) request **7.59 s**, then 0.18 to 0.52 s | PASS | Low (D13) |
| A19 | Bond sitemaps `/bonds/sitemap.xml` and `/bonds/sitemaps/1.xml` | Readable XML | Index lists 3 files. `1.xml` body is a gzip stream; my client received no `Content-Encoding` on GET through the test proxy, Playwright reported `gzip` but the text still decoded as binary. Source sets the header (`app/bonds/sitemaps/[n]/route.ts:12`), so this may be an artefact of the test proxy. After `gunzip`: 12,000 addresses, `lastmod` 2026-12-22 | NOT TESTED (needs a check from outside this proxy) | |
| A20 | `robots.txt` | Sane rules | Disallows `/admin`, `/api/`, `/redeem`, `/account`; lists both sitemaps | PASS | |
| A21 | `llms.txt` | Points to the live site | **63 links point to `https://10bonds.fly.dev/...`, 0 to `10bonds.com`** | FAIL | Medium (D4) |
| A22 | Legal pages (`/terms`, `/privacy`, `/disclaimer`, `/legal-notice`, `/cookies`) | Load, dated | All 200; Terms "Version 2026-12-19.1 - Updated 19 Dec 2026" | PASS | |
| A23 | Cookie banner behaviour | No storage before choice, choice persists | Before choice: `localStorage` empty, no cookies. "Reject" stores `tb_cookie_consent` and `tb_no_count`, banner gone after reload | PASS | |
| A24 | Cookie banner in IT / FR / DE | Page language | `/it`, `/fr`, `/de` and broker pages show the **English** text "Functional cookies and an anonymous page count only..." (the translation exists in `lib/cookieText.ts` but follows the `tb_lang` cookie, not the URL) | FAIL | Medium (D5) |
| A25 | Dark mode toggle persistence | Survives reload and other pages | body `rgb(245,245,247)` to `rgb(18,18,20)`, `localStorage.tb_theme=dark`, still dark after reload and on `/pricing` | PASS | |
| A26 | Widget / embed (`/widget`, `/embed/yields?lang=en`) | Works on another site | Framed from a third-party page: renders the yields table, `frame-ancestors *`, "Data as of 22 Dec 2026". Embed snippet uses `https://10bonds.com/embed/yields` | PASS | |
| A27 | Layout 390 / 768 / 1400 px, 27 pages | No sideways scroll, no clipped text | No page scrolls sideways at any width. Wide tables (`/privacy`, `/cookies`, `/legal-notice`, `/pro`) sit in their own scroll boxes. **At 768 px on `/fr` and `/fr/courtiers-obligations` the header button "Inscription gratuite" is cut off at the right edge** (screenshot `live-768-_fr.png`: shows "Inscription gra") | FAIL | Medium (D6) |
| A28 | Keyboard reachability | Main controls reachable, focus visible | Header, horizon/risk buttons, "Show 10 bonds", forms, pricing buttons all reachable in a sensible order; no control without a focus style except the embed `iframe`. **No skip-to-content link on any page. On the home page the cookie Accept/Reject buttons come last in the tab order (after about 30 tab stops)** | FAIL | Low (D10) |
| A29 | Page weight and load timing (no throttle; mobile at 4x CPU) | LCP < 2.5 s, CLS < 0.1 | Desktop: LCP 169 to 291 ms, CLS 0 to 0.005, transfer 197 to 305 KB, 17 to 35 requests, JS 143 to 241 KB. Mobile 390 (4x CPU): LCP 244 to 313 ms; **CLS 0.269 on `/` and 0.169 on `/it`** (one unthrottled run gave 0.004: the shift comes from the chart block, slide buttons and footer moving about 13 px while the page settles) | FAIL (mobile CLS) | Low (D9) |
| A30 | Console and network on all pages | No errors | **Every page logs one warning: `Error with Permissions-Policy header: Unrecognized feature: 'interest-cohort'`.** No failed requests, no 4xx except the deliberate 404 page | FAIL | Low (D8) |
| A31 | Stale-data banner (bond copy is from 22 Dec) | Visitor is told, honestly and with a date | **Desktop** (results screen): amber, 11 px, one line "These returns are 10 days old and may be out of date. Check current prices with your broker." (no date, `truncate`). **Mobile 390 px: the warning is not shown at all** (it sits in a section that is `display:none` on small screens); only the footnote "Prices updated every Monday, last update 22 Dec 2026, 02:34" appears. "Updated every Monday" is false since 28 Dec was missed. `/how-we-calculate` says a bond "more than 5 trading days old is left out": true only relative to the newest quote, so a whole stale copy is not withheld. `llms.txt` says "updated every Monday". Bond pages and the embed say "Data as of 22 Dec 2026" (honest, dated) | FAIL | Medium (D2) |
| A32 | Dates on English pages read like `03 Nov 2026` | All human dates in that format | Sitemap crawl: guide `how-to-compare-bonds-2026` shows "Updated: 19 October 2026" (its own header says "19 Oct 2026") and `bond-yield-calculator-excel` uses "15 November 2026" in a worked example; `/terms` shows the version id `2026-12-19.1` (an id, fine). Bond pages, terms, how-we-calculate, embed, footers are correct. Copyright line "(c) 2027" correct | FAIL | Low (D7) |
| A33 | Anonymous access to private routes | Refused | `/admin` 307 `/login?next=/admin`; `/account` 307 `/login`; `/redeem` 307 `/pricing`; `/api/admin/download/db` and `/download/code` 404 | PASS | |
| A34 | Numbers on list vs detail page, 5 bonds | Same yield, price, rating | Visitor list hides names and ISINs and bond pages hide yield/price ("See plans"), so the same bond cannot be matched. Done instead: list vs API (A3) and risk class/maturity/coupon on two detail pages. List vs detail with yield and price needs a Plus account | NOT TESTED | |
| A35 | Lighthouse scores | Report | Not run (tool not installed); see A29 for measured values | NOT TESTED | |

## B. LOCAL production build (signed in, admin, 2FA)

| # | Workflow | Expected | Observed (evidence) | Status | Sev |
|---|---|---|---|---|---|
| B1 | Role matrix (`scripts/e2e-roles.mjs`, visitor/free/plus/premium/pro/admin/admin-as-user/admin-needs-2FA) | Each role sees only what it may | **139 PASS, 0 FAIL, "ALL PASSED"**: all admin pages and admin APIs refused for every non-admin role, Download DB / Download code 404 for every non-admin role, cross-site POST refused by the guard (403), forged session cookie refused, plan gates (`/api/bonds/lookup` 403 visitor/free, 200 plus), double-click on checkout creates 1 session, at 1400 and 390 px | PASS | |
| B2 | Admin 2FA | Code required, wrong refused, replay refused | `/admin` with password-only session shows no admin data; wrong code "That code is not correct."; right code opens the admin; the same code used again in another browser is refused | PASS | |
| B3 | Login lockout | Message after repeated failures | After 10 wrong passwords in a row: "Too many attempts. Please try again later."; the **correct** password is then also refused. It triggers at 10 (per address and account, `lib/rateLimit.ts`), before the documented 20 of `lib/loginLockout.ts:11`; the message gives no time ("later") | PASS | Low (D15) |
| B4 | Reset password without a valid token | Clear refusal | Submitting shows "This link is not valid any more. Ask for a new one." | PASS | |
| B5 | ISIN search as Plus (valid, lower-case, spaces, unknown, invalid, too long, script text, empty) | Correct handling | Valid, lower-case, padded and spaced inputs all find the bond; unknown and check-digit-wrong ISIN: "We do not show this bond: it is unknown, or it has no rating, or it is not available"; `ABC`, script text, 40 chars, empty: "That is not a valid ISIN (2 letters, 9 letters or digits, 1 digit)". No console errors. **Maturity is shown as `2028-04-15` (ISO), not `15 Apr 2028`** | FAIL | Medium (D3) |
| B6 | Sign-up validation (UI) | Rules enforced | Submit disabled without terms; 5-character password blocked ("Please lengthen this text to 8 characters"); existing e-mail: "An account with this email already exists. Please sign in." (tells a stranger whether an e-mail is registered, normal trade-off, noted) | PASS | |
| B7 | Account page (free, plus, premium; 1400 and 390) | Right plan, no secrets | Plan shown correctly, upgrade cards, current plan marked, no sideways scroll, no console error, no password hash (B1) | PASS | |
| B8 | Plan limits | Gate messages | Free user asking for an exact year: 403 "Picking an exact year is included in Plus." | PASS | |
| B9 | Empty Finder result | Explain | "No portfolio for this risk level", 0 bonds, dashes in the counters | PASS | |
| B10 | Daily search limit message | Clear text, way to upgrade | With the server answer mocked to 402: "You've used today's free searches / The free account includes 10 searches a day. They renew at midnight, Rome time... See the Plus plan" (1400 and 390 px, no sideways scroll) | PASS | |
| B11 | Daily search counter really counting to 10 | Blocks the 11th search | Not possible: empty results are not counted (`used` stayed 1 across 10 searches) and there are no computed lists locally | NOT TESTED | |
| B12 | Checkout API (Stripe stand-in) | Needs the consent tick, returns the Stripe URL | Without `startNow`: 400 "Please tick the box to start your plan straight away."; with it: 200 and `url` from the stand-in (`http://127.0.0.1:3312/pay/..`); unknown plan 400; admin 400 "already has every plan"; a visitor gets 401 (B1). The redirect host is whatever Stripe returns | PASS | |
| B13 | Admin pages as admin, 31 pages x 390/768/1400 | Open, no errors | 90 of 93 loads clean (200, no error text, no console error, no sideways scroll, including Data coverage and Credit research). `/admin/shortlist` logs a 404 at each width: `components/ShortlistAdmin.tsx:263` asks `/api/admin/shortlists/compare?id=1...` although no shortlist with id 1 exists | FAIL | Low (D11) |
| B14 | Admin data content (data coverage numbers, credit research jobs, download as owner) | Real figures | Local database has no real data and the owner's download needs the production admin | NOT TESTED | |
| B15 | Portfolio / shortlist save, excluded bonds, list vs detail for a signed-in user | Saves and reloads | Needs computed lists (see top) | NOT TESTED | |
| B16 | Repo browser scripts | Still run | `scripts/e2e-local.mjs` stops at line 15 (expects `[data-testid="cookie-necessary"]` on the first banner, which now only has Details / Reject / Accept); `scripts/search-limit-check.mjs` fails at line 16 (it never clicks "Show 10 bonds" nor the disclaimer). Tooling is stale, not the site | FAIL | Low (D16) |
| B17 | Local build and start | Builds | `npm run build` exit 0 on `2e804ec`. `next start` warns that `output: "standalone"` should use `node .next/standalone/server.js` | PASS | |
| B18 | Local database setup from zero | Self-contained | The app expects the schema `app` to exist (`create schema app` was needed; `[signup] failed: 3F000 schema "app" does not exist`), and the DB address must contain `localhost` (not `127.0.0.1`) or it tries TLS. Worth one line in `docs/DATABASE.md` | PASS (with a note) | Low |


## Defects, ordered by severity

| ID | Sev | Defect | Where (file:line) | Evidence |
|---|---|---|---|---|
| D1 | Medium | Live bond data is 10 days old and the weekly update promised "every Monday" did not happen on 28 Dec. Not a browser bug, but it is what every visitor sees. | data pipeline (outside this test) | `asOf 2026-12-22T01:34:22Z` in `/api/bonds`; site footers say "updated every Monday" |
| D2 | Medium | Stale-data warning is incomplete: missing on mobile (390 px), no date in the sentence, 11 px and `truncate` (can be cut on narrow columns), and the wording around it ("Prices updated every Monday", "updated every Monday", "more than 5 trading days old is left out") is not true for a whole copy that is stale. | `components/Finder.tsx:1002` (inside the `hidden` desktop section); `lib/landingText.ts:12`, `:93`; `lib/selectionMethod.ts:25`; `app/how-we-calculate/page.tsx` | Mobile full-page screenshot `home-live-390-results.png`: only the footnote with the date; `stale3.cjs` run: element found but inside `display:none` |
| D3 | Medium | ISIN search result shows the maturity as `2028-04-15`, breaking the date rule (`15 Apr 2028`). | `components/SingleBond.tsx:289` (`bond.maturity`; use `formatDate`) | B5 |
| D4 | Medium | `llms.txt` lists 63 URLs on the old host `10bonds.fly.dev` (default of `SITE_URL`), so AI crawlers are sent to the old name. | `lib/seo/crawl.ts:7` (default); used by `lib/seo/llms.ts` | `curl https://10bonds.com/llms.txt`: 63 `fly.dev`, 0 `10bonds.com` |
| D5 | Medium | Cookie notice is English on the IT/FR/DE sites for a first-time visitor (language taken from the `tb_lang` cookie, not the page URL). | `components/UsageStats.tsx:19` (`useState("en")`) and `:85`; texts exist in `lib/cookieText.ts` | `/it`, `/fr`, `/de`, `/fr/courtiers-obligations` |
| D6 | Medium | French header at 768 px: the "Inscription gratuite" button runs past the right edge and is cut off (page itself does not scroll). | header nav `app/layout.tsx:73`, label in `lib/navText.ts:13` | `live-768-_fr.png` |
| D7 | Low | Long-form dates on English pages ("Updated: 19 October 2026", "15 November 2026" in a worked example). | `lib/seo/guidesEn.ts:335` | guide `how-to-compare-bonds-2026`, `bond-yield-calculator-excel` |
| D8 | Low | Console warning on every page: `interest-cohort` is no longer a known Permissions-Policy feature. | `next.config.mjs:9` | every page load |
| D9 | Low | Mobile layout shift on the home page under load (CLS 0.269 at 4x CPU, 0.169 on `/it`); unthrottled 0.004. | chart block / slide buttons / footer on `/` | `perf.cjs`, `cls.cjs` runs |
| D10 | Low | No skip-to-content link; cookie buttons last in keyboard order on the home page. | `app/layout.tsx` | `kbd.cjs` run |
| D11 | Low | Admin shortlist page requests a shortlist that may not exist (404 in the console). | `components/ShortlistAdmin.tsx:263` | B13 |
| D12 | Low | `/api/bonds?duration=1e9...` answers 202 "pending" forever instead of a 4xx. | `app/api/bonds/route.ts` (duration handling) | A5 |
| D13 | Low | First `sitemap.xml` request after idle took 7.6 s (then 0.2 to 0.5 s). | `app/sitemap.xml` | A18 |
| D14 | Low | `/reset-password` with no token shows a normal form; the error only comes after submit. | `app/reset-password` | A14 |
| D15 | Low | Lockout message has no duration; the documented limit (20) differs from the effective one (10). | `lib/loginLockout.ts:11`, `app/api/auth/login/route.ts:21` | B3 |
| D16 | Low | `scripts/e2e-local.mjs:15` and `scripts/search-limit-check.mjs:16` are out of date with the current banner and Finder. | those lines | B16 |

## Only Livio's authenticated Chrome can check these (exact list)

1. **Real sign-in on 10bonds.com** with his own admin account, including the real authenticator code (2FA was tested only against a local account).
2. **Stripe checkout, live mode:** click Subscribe on `/pricing` as a signed-in free user, confirm the browser lands on `checkout.stripe.com` with the right plan and price (EUR 9 and EUR 19), then stop before paying. Also the customer portal link and cancel.
3. **Plus/Premium list vs detail on real data:** on the home page with a Plus account, note yield / duration / risk / price of 5 ranked bonds, open each ISIN page and compare; then ISIN search with a real ISIN, lower-case and with spaces (the visitor input is disabled, so the live ISIN search was never exercised).
4. **The 10-searches-a-day limit on live** with a free account (11th search shows the limit text, counter in the header).
5. **Portfolio, shortlist and excluded-bonds save and reload** on live data (no local data exists).
6. **Admin pages with live data:** `/admin/data-coverage`, `/admin/credit-research`, `/admin/bond-data`, and that "Download DB" and "Download code" work for the owner only (non-owners get 404 in all tests).
7. **E-mail round trips:** sign-up verification, forgot-password link, weekly top-10 e-mail (no mailbox here).
8. **Bond sitemaps** `https://10bonds.com/bonds/sitemaps/1.xml` opened in a normal browser (A19) and Google Search Console's read of it.
9. **Lighthouse** in Chrome DevTools for `/`, `/pricing`, one bond page (mobile profile).

## Tested by others, reused (not re-claimed)

`scripts/e2e-roles.mjs` (139 checks, B1) was run as is, unchanged. Nothing else was reused.

## Not claimed

Acceptance is **not** claimed for anything marked NOT TESTED or FAIL above. The live site was only used anonymously (GET requests, one failed login with a made-up account, one client-side sign-up form check, a few read-only API GETs with odd parameters). No account, payment, e-mail or write happened on production.
