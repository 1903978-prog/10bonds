# Frontend quality pass: dark mode, page weight, real speed numbers (31 Dec 2026)

Measured on a local production build with the sample data and a throw-away local database (never production). The live site was only read (GET) by Lighthouse.

## 1. Admin pages in dark mode (VERIFIED in a browser)
Signed in as a local admin (the local e2e seed, `scripts/e2e-seed.mjs`), all 33 `/admin/*` pages at 390 and 1400 px, dark mode, axe WCAG AA.
Before: failures on the yellow header pills (2.2:1), the amber "Load the 20 bonds" button (2.1:1), the shortlist tab counts (3.9:1), the shortlist rows (1.3:1), and the blue buttons (2.6:1, fixed in PR 632).
After PR 632 + this PR: 0 serious/critical findings on all 33 pages at both widths.
Still failing in LIGHT mode (not changed here so light stays pixel-identical; both are small admin-only bugs): `/admin` amber button white on amber 2.14:1, and the shortlist tab count 3.1:1.
Not exercised: pages that only show after an action (pop-ups, error states, e-mail preview bodies).

## 2. Real speed numbers, LIVE site (Lighthouse 12, 31 Dec 2026, one run per page)
| Page | Mobile perf | Mobile LCP | Desktop perf | Desktop LCP | Accessibility | Transfer |
|---|---|---|---|---|---|---|
| `/` | 98 | 1.2 s | 100 | 0.4 s | 96 | 299 KiB |
| `/login` | 98 | 1.2 s | 100 | 0.4 s | 96 | 287 KiB |
| `/pricing` | 100 | 1.2 s | 100 | 0.4 s | 96 | 197 KiB |
| `/isin-search` | 99 | 1.2 s | 100 | 0.4 s | 96 | 291 KiB |
CLS is 0 to 0.003. Best practices 100 everywhere. The only accessibility finding is "touch target size" (footer links `/privacy` and `/widget` on phones, and the show-password button on `/login`); not changed because it moves pixels.
`/login` transfers 287 KiB live, nearly the same as the home page (299 KiB): that is the finder code this PR stops loading.

## 3. Pages that loaded the home page's finder code (fixed here)
Uncompressed JavaScript at 390 px, local build, before to after: login 756K to 479K, sign-up 756K to 479K, ISIN search 766K to 495K, methodology 742K to 465K; Terms, Selection methodology and the password pages were fixed the same way.
Cause: a page whose own code never uses `next/link` is given the home page's chunk list for the shared Link code. `components/LinkChunkAnchor.tsx` puts one hidden link in each such page.
Not fixed: the 404 page still loads the home chunk (742K). A Link in `not-found.tsx` and a client Link in the layout both changed nothing. Next's `globalNotFound` option is the next thing to try.

## 4. What switching off `experimental.inlineCss` would do (MEASURED, NOT CHANGED; Livio's 30 Oct 2026 decision)
Today the 87 KB style sheet is written into every page, and Next writes it a second time inside the page data, so every page carries about 170 KB of CSS before its own content.
Lighthouse mobile (simulated slow 4G), local build, median of 5 runs, switching it off:
| | Home page HTML (raw / gzip) | LCP (first visit) | Total transfer |
|---|---|---|---|
| inlineCss ON (today) | 370 KB / 62 KiB | 1018 ms | 320 KiB |
| inlineCss OFF | 202 KB / 28 KiB | 912 ms | 305 KiB |
`/login`: HTML 203 KB to 31 KB raw (44 to 11 KiB gzip); LCP 940 to 911 ms. `/pricing` raw HTML 216 KB to 45 KB.
So a first visit gets about 100 ms faster on a slow phone (one more request is paid, but the HTML is much smaller), and the style sheet is cached for every later page. The cost: the page cannot draw until the style sheet file arrives, which is what the 30 Oct decision wanted to avoid; the local test shows no loss. A yes/no for Livio.

## 5. Dark mode fixes in this PR (CSS only; light mode untouched)
Chart axis labels (3.4:1), the gold marker and its label (2.7:1), admin chart lines (2.6 to 3:1), red and green status text and boxes (2.6 to 3.4:1), the yellow admin header pills, the amber button, shortlist tab counts and rows, and the 404 page, which ignored dark mode (its page is sent without the early theme script; `ThemeToggle` now applies the saved choice).
