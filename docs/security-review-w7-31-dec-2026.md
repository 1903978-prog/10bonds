# Security review, worker W7 (31 Dec 2026)

Scope: our own app, tested only on a local copy (throwaway database, Stripe stand-in). Nothing was sent to production.
Class of the fix in this PR: **RED** (`middleware.ts` is an auth/admin path), so it needs Livio's exact-SHA GO.

## Fixed in this PR
- **Cross-site writes refused.** Before, a POST sent from another website's page (with the right cookie) reached the route; only the cookie's SameSite=Lax rule stopped it. `lib/sameOrigin.ts` now answers 403 to any browser POST/PUT/PATCH/DELETE on `/api/*` whose `Origin` is not our own host. Requests with no Origin (Stripe webhook, credit worker, scheduled callers) are untouched. Tests: `lib/sameOrigin.test.ts`, three new checks in `scripts/e2e-roles.mjs`.
- **Limits of the guard:** it covers only write methods (POST/PUT/PATCH/DELETE) on `/api/*`. It does not cover server actions or POST routes outside `/api/`, and it compares the host only, not the scheme (HTTPS is forced by `force_https` in `fly.toml`). The SameSite=Lax cookie remains the second layer.
- Role matrix now also covers the Download DB and Download code routes.

## Checked, no problem found
- Role matrix (visitor, free, plus, premium, pro, admin viewing as user, admin without 2FA, admin): 135 of 135 checks pass. Download DB / Download code: 404 for every role except the owner's own admin. Forged cookies (bad signature, expired, a 2FA cookie used as a session, junk, SQL text) are all refused.
- Download code: only a 302 to GitHub's zip of the live commit. Our server never packs files, so no `.env`, secrets or local files can be added. History scan found no real keys (only an example file, a local test password and the sealed-box code).
- Headers: CSP with per-request nonce and `frame-ancestors 'none'`, HSTS 1 year, X-Frame-Options DENY, nosniff, COOP/COEP/CORP, no CORS headers at all (no foreign site may read the API). Private pages and APIs answer `no-store` or `private, no-cache`.
- Cookies: HttpOnly, Secure in production, SameSite=Lax.
- Stripe webhook: HMAC signature checked, 5-minute window, constant-time compare; plan state is re-read from Stripe, so a replayed or late event cannot overwrite a newer plan.
- Public POST routes (consent, corrections, count, events, auth): rate limits, size limits or strict parsing present; the one `unsafe()` that takes request input (`bond-efficiency`) uses a fixed column list and bound values; sign-in `next` goes through `safeNext` (same site only).
- 2FA: 6-digit codes cannot be replayed, secret stored sealed, 10 tries per 15 min per address and per account, backup codes removed once used.

## For Livio to decide (nothing changed, nothing weakened)
1. **Database download holds customer data.** It leaves out passwords, 2FA codes, tokens, secrets and promo codes, but it does include every user's e-mail and the Stripe customer/subscription ids (and e-mails in outreach, consents, e-mail log). That is likely intended for a data copy; say if the e-mail and Stripe columns should also be left out.
2. **Sessions last 30 days and the admin 2FA cookie 30 days.** Sessions are signed cookies; "log out everywhere" works through `sessions_valid_after`. A shorter admin lifetime (for example 7 days) is a one-line change, but it is a sign-in rule, so it is your call.
3. **Backup codes are 8 characters (about 40 bits) and stored as plain SHA-256.** A stolen database dump could let someone guess them offline. Longer codes would only affect newly issued codes.
4. **Lost authenticator:** the only way in is a backup code. With none left there is no web reset; recovery means a manual database change. Keep the 10 codes offline.
5. **Rate limits live in memory, per machine.** Fine with one machine (`min_machines_running = 1`); if a second machine is added the limits double.

## Dependencies (`npm audit`: 4 critical, 3 high, 10 moderate)
- **Dev-only (not in the shipped app):** vitest, vite, tinypool, cross-spawn, eslint plugins, js-yaml, minimatch. Real risk only on a developer machine or CI.
- **`next` 15.5.31 (moderate) and its `postcss` (high, source-map file read at build time):** the fix is Next 16, a major upgrade. Not done here; plan it as its own release.
- **`xlsx` 0.18.5 (high: prototype pollution, ReDoS):** used only by the admin bond-import route, i.e. files the owner uploads. No fixed version on npm (SheetJS ships fixes from its own site). Risk is low while only the owner uploads; do not open that route to others.
- **UNVERIFIED / NOT APPLIED:** GitHub secret scanning and push protection, and branch protection, cannot be seen from the repository. Check: https://github.com/1903978-prog/10bonds/settings/security_analysis, switch "Secret scanning" and "Push protection" on if they show "Disabled". No rotation is needed: nothing real was found.
