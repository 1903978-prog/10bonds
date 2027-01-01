# W16 anonymous acceptance, https://10bonds.com

Date: 01 Jan 2027
Live version (/api/health/version): sha `0709d4046a5c984bdac83dbdf2129b4e16674346`, approval `REL-0060`.
Tool: Playwright Chromium, sequential. Desktop 1440x900; phone = iPhone 13 emulation in Chromium (not real Safari/WebKit). No sign-up, login, payment or form submission.

| Step | Desktop | Phone | Evidence |
|---|---|---|---|
| Home loads (status, time, console errors, no horizontal overflow) | PASS | PASS | desktop load 1.06-1.36 s, FCP 0.51-0.64 s, TTFB 0.25 s; phone load 1.13-1.24 s, FCP 0.35-0.68 s; 0 console errors; overflow 0. `w16/*-01-home.jpg` |
| Landing chart fully visible on first visit | PASS | **FAIL (F3)** | `w16/phone-01-home.jpg`: x-axis labels cut off while the cookie banner is shown |
| Open finder from landing; consent box; list appears | PASS | PASS | list in 1.8-2.1 s; `w16/*-02-consent.jpg` |
| Slider direction: left = highest return, right = lowest | PASS | PASS | position 1: 7.06% / loss 6.78%; position 30: 3.75% / 0.10% (EUR Medium) |
| EUR Short: every slider position, 10 rows, return and loss never fall as risk rises | PASS | PASS | 30 positions; 5.07% / 1.53% (high risk) to 3.61% / 0.03% (low risk) |
| EUR Medium: every slider position, 10 rows, return and loss never fall as risk rises | PASS | PASS | 30 positions; 7.06% / 6.78% (high risk) to 3.75% / 0.10% (low risk) |
| EUR Long: every slider position, 10 rows, return and loss never fall as risk rises | PASS | PASS | 26 positions; 5.57% / 3.63% (high risk) to 4.22% / 0.43% (low risk) |
| USD Short: every slider position, 10 rows, return and loss never fall as risk rises | PASS | PASS | 25 positions; 6.44% / 0.31% (high risk) to 5.35% / 0.03% (low risk) |
| USD Medium: every slider position, 10 rows, return and loss never fall as risk rises | PASS | PASS | 27 positions; 6.79% / 1.00% (high risk) to 5.60% / 0.13% (low risk) |
| USD Long: every slider position, 10 rows, return and loss never fall as risk rises | PASS | PASS | 29 positions; 7.74% / 4.99% (high risk) to 6.21% / 0.81% (low risk) |
| Header return and duration = mean of the 10 rows | PASS | PASS | max gap 0.007 pp return, 0.06 yr duration (rounding) |
| Previous / next portfolio | PASS | PASS | Medium pos 15: 5.29%; next: 5.40%; previous restores the same 10 rows. `w16/*-04-next.jpg` |
| Switch EUR / USD | PASS | PASS | USD lists, 5,130 bonds searched (desktop); phone boxes identical to desktop. `w16/*-05-usd.jpg` |
| All 10 rows reachable on screen | PASS | PASS | phone list scrolls inside the results sheet, `w16/phone-11-rows-scrolled.jpg` |
| Open one bond page from the list | NOT TESTED | NOT TESTED | names and ISINs are locked for anonymous visitors; row links go to /signup |
| Bond page by direct URL /bonds/IT0005436693 | PASS | PASS | 200, 0.71-0.98 s, no errors. `w16/*-06-bond.jpg` |
| Pricing page | PASS | PASS | 200, 0.43-0.47 s; Free 0, Plus 9, Premium 19, Pro 89 EUR. Subscribe not clicked. `w16/*-07-pricing.jpg` |
| Language switch EN to IT, FR, DE: URL and visible headings translated | PASS | PASS | no English headings on the landing pages; `w16/*-10-*.jpg` |
| Page language tag (`<html lang>`) matches URL after using the switch | **FAIL (F4)** | **FAIL (F4)** | stays `en` on /it, /fr, /de (6 s wait); a direct load is correct (`it`, `fr`, `de`) |
| No clipped headings (FR landing, 1440) | **FAIL (F2)** | PASS | `w16/desktop-11-fr-heading.jpg`: "compromis." cut off |
| Nonexistent URL shows the 404 page | PASS | PASS | HTTP 404, "Page not found" + Find bonds. `w16/*-09-404.jpg` |
| https://10bonds.com/finder | 404 | 404 | no such route in the app; shows the same 404 page. `w16/*-08-finder-url.jpg`. Finder lives at `/` |
| Price data is current | **FAIL (F1)** | **FAIL (F1)** | site says "Prices updated every Monday, last update 22 Dec 2026" and "10 days old and may be out of date"; Monday 28 Dec 2026 update is missing |

Per-step values (every slider position: return, expected loss, average duration, 10 rows as return/duration/risk): `w16/slider-sweep.csv`. Bond names are locked for anonymous visitors, so which 10 bonds are listed is NOT TESTED.

Timings: a slider step settled in 1.1-2.0 s (includes the test's own 0.6-0.75 s quiet wait).

## Failures
- F1 (data): prices are from 22 Dec 2026; the promised Monday update of 28 Dec 2026 did not appear. Cause not investigated.
- F2 (cosmetic): FR landing slide title clipped at 1440 px wide.
- F3 (cosmetic): phone first visit, landing chart x-axis clipped while the cookie banner takes height.
- F4 (accessibility/SEO): client-side language switch leaves `<html lang="en">`.

## Not tested
Bond page opened from the list; bond names/ISINs; anything needing an account (free, Plus, Premium, Pro, admin); ISIN search results; 1-bond mode; chart / heat map tabs; Excel download; finder interaction on IT/FR/DE pages; real iOS Safari.
