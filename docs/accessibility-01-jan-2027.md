# Accessibility and UX robustness check, 01 Jan 2027

Worker W20. Method: production build of `main` (16c41f8) on a local throwaway Postgres; axe-core 4.14 (WCAG 2.0/2.1 A and AA rules) in Chromium; Playwright for keyboard, zoom, width, forms and motion. Nothing touched production or real data.

## Coverage
67 page loads per theme: 31 public pages (home, about, pricing, login, sign-up, forgot/reset password, methodology pages, knowledge, legal pages, widget, redeem, DE/FR/IT broker pages, a 404), 3 signed-in views (Plus, Premium, Pro incl. Pro terms), 33 admin pages. Light and dark. Not covered: pages that need bond rows (`/bonds/<isin>`, `/risk-assessment`, `/price-drops`, `/bond-card` answer 404 or redirect on the sample data, so they were not scanned); screen-reader listening (only accessible names and roles were checked by machine).

## Violations (axe, WCAG 2.1 AA), affected elements
| Rule | Light before | Light after | Dark before | Dark after |
|---|---|---|---|---|
| label (inputs without name) | 72 | 0 | 72 | 0 |
| aria-prohibited-attr (aria-label on plain span) | 27 | 0 | 27 | 0 |
| select-name | 0 | 0 | 17 | 0 |
| color-contrast | 2 | 1 | 1 | 0 |
| link-in-text-block (dark) | 0 | 0 | 2 | 0 |
| scrollable-region-focusable | 2 | 1 | 2 | 1 |
| **Total** | **103** | **2** | **121** | **1** |

Notes on the numbers. "Before" used the unfixed build; in that run `/`, `/?preview=plus` (both themes) and `/admin/seo` (light) timed out, so they had no baseline (the dark baseline did scan `/admin/seo`, where the 17 select-name hits were found). "After" comes from a full 67-page scan taken before the last three small fixes, followed by a re-scan of the 11 affected pages (all admin pages that had findings, the home page signed out and Premium, IT broker page, calculator page) in both themes: 0 violations on those. The remaining 2 (light) / 1 (dark) are all in `components/AdminData.tsx` on `/admin` (RED path, see proposals). `/admin` itself was not part of the last re-scan.

## What was fixed (all non-RED, guarded by `lib/a11yGuard.test.ts`)
- Skip link "Skip to main content" (IT/FR/DE translated) as first tab stop, target `<main id="main">`; verified: first Tab focuses it, Enter moves focus to main.
- Reduced motion: global `prefers-reduced-motion` rule ends transitions, animations and smooth scroll. Verified with reduced motion on: 0 elements animating on the home page.
- Risk bands admin: 60 number inputs now named "Position N: average risk from/to".
- Broker admin: checkboxes named "Show <broker> in the list"; the 3 textareas named.
- SEO admin Overview: 17 status selects named.
- Bond import: file input named.
- Legal-risk admin: status dots get `role="img"` (aria-label was illegal on a plain span, 41 dots).
- Funnel admin table: scrollable area is keyboard-focusable and labelled.
- Shortlist admin tabs: count text no longer faded (contrast 3.1 to passing).
- Dark mode (W4 work re-verified: only 3 contrast findings on 67 dark pages, none on the admin set; these two leftovers are fixed): white text on the light-blue CTA in articles (2.6:1, now dark text) and article links that were colour only (2.4:1 against text). Article links are now underlined in both themes.
- Finder pop-ups (upgrade pop-up, phone results sheet, side panels) now close with Escape.

## Manual checks (light, 1280 px, 12 public pages)
- Keyboard: 59 Tab presses per page, 28 to 59 distinct stops, focus ring on every stop (0 without), no trap. Skip link first on all 12.
- Landmarks and headings: exactly one `<main>`, one `<footer>`, one `<h1>`, no heading level skipped, on home, Premium home, Pro, admin and admin SEO. Page language attribute matches the page (`de` on the DE page).
- Screen-reader names: 0 unnamed buttons or links on those 5 views.
- Reflow: no sideways scroll at 320 px, at 200 percent zoom (640 px wide) or at 400 percent (320 px) on the 12 pages.
- Forms (login, sign-up, forgot password, ISIN search): every field has a label; autocomplete set correctly (username, current-password, new-password, email). Empty submit shows the browser's own "required" message and moves focus to the first invalid field.
- Cookie banner is `role="dialog"` with a name.

## Screenshots
- `docs/accessibility-01-jan-2027/skip-link-focused.png`: About page after one Tab press. The dark "Skip to main content" pill sits top left above the header with a visible focus ring; before the fix the first Tab landed on the logo.

## Proposals for RED files (not changed)
1. `components/AdminData.tsx` (`/admin`): "Load the 20 bonds" button is white on `bg-amber-500` (2.14:1): use `bg-amber-700`. The `consolidated-comparison` scroll box needs `tabIndex={0} role="region" aria-label="Consolidated comparison"`. Clears the last 2 light and 1 dark violations.
2. `components/AuthForm.tsx` (login, sign-up) and `PasswordReset.tsx`: server error messages have no `role="alert"`/`aria-live`, and invalid fields have no `aria-invalid`/`aria-describedby`; a screen-reader user is not told that sign-in failed. Add `role="alert"` on the message and `aria-invalid` plus `aria-describedby` on the fields.
3. `components/AccountNotices.tsx` welcome dialog and `components/ConsentGate.tsx` (both `aria-modal`): no Escape key handler found in the source (ConsentGate has a focus trap). Not run in a browser; unverified.
4. Sign-up has one unlabelled text input (autocomplete off). It is probably the bot-trap field; make sure it stays `aria-hidden` and `tabIndex={-1}`. Not confirmed.

## Not verified
Real screen readers (NVDA, VoiceOver); mouse-only and touch flows; Escape on the Finder pop-ups in a browser (covered by a source test only); colour contrast of images and charts (axe cannot read canvas or SVG meaning); pages needing real bond data; IT/FR/DE pages beyond one each.

## Score: accessibility 8.0 / 10
Evidence: 0 axe violations on 66 of 67 scanned pages in both themes after fixes, 2 and 1 on `/admin` in a RED file; full keyboard, reflow, reduced-motion and landmark checks pass. Held back from 9+ by: sign-in/sign-up errors not announced to screen readers (proposal 2), the unchecked modals (3), no real screen-reader test, and the bond-detail pages not scanned. Before: unmeasured in this form; the axe baseline above (103 and 121 affected elements, no skip link, no reduced-motion rule) would have scored about 6.0.
