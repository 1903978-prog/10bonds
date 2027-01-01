# W01 public link crawl, 01 Jan 2027

Anonymous, sequential (max 1 request/second), https://10bonds.com.

- Addresses requested: 343 (status counts: 200: 286, 307: 3, 404: 54).
- Sitemap: 255 URLs; 150 sampled across page types and en/it/fr/de; 255 sitemap URLs requested in total.
- 404/5xx among sitemap URLs or links found on crawled pages: 0.
- All 404s below come from typed or old-style addresses tried by hand. No 5xx seen.
- Not covered: signed-in pages, and links repeated in one family beyond the first 3 per family.

## 404 / 5xx

| Address | Status | Linked from | Action |
|---|---|---|---|
| /.well-known/security.txt | 404 | nowhere (typed) | Not changed: no such content on the site |
| /ads.txt | 404 | nowhere (typed) | Not changed: no such content on the site |
| /alerts | 404 | nowhere (typed) | Not changed: no such content on the site |
| /apple-touch-icon-precomposed.png | 404 | nowhere (typed) | Not changed: no such content on the site |
| /apple-touch-icon.png | 404 | nowhere (typed) | Not changed: no such content on the site |
| /blog | 404 | nowhere (typed) | Not changed: no such content on the site |
| /bond-card | 404 | nowhere (typed) | Intentional: admin only or no such page; left as 404 |
| /bond-finder | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/` |
| /bonds | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/` |
| /calculator | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/knowledge/bond-yield-calculator` |
| /contact | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/legal-notice` |
| /de/finder | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/de` |
| /de/guides | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/de/ratgeber` |
| /de/pricing | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/pricing` |
| /embed | 404 | nowhere (typed) | Not changed: no such content on the site |
| /en | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/` |
| /en/guides | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/knowledge` |
| /faq | 404 | nowhere (typed) | Not changed: no such content on the site |
| /favicon.png | 404 | nowhere (typed) | Not changed: no such content on the site |
| /feed.xml | 404 | nowhere (typed) | Not changed: no such content on the site |
| /finder | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/` |
| /fr/finder | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/fr` |
| /fr/pricing | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/pricing` |
| /glossary | 404 | nowhere (typed) | Not changed: no such content on the site |
| /guides | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/knowledge` |
| /help | 404 | nowhere (typed) | Not changed: no such content on the site |
| /humans.txt | 404 | nowhere (typed) | Not changed: no such content on the site |
| /imprint | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/legal-notice` |
| /it/about | 404 | nowhere (typed) | Not changed: no such content on the site |
| /it/bonds | 404 | nowhere (typed) | Not changed: no such content on the site |
| /it/finder | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/it` |
| /it/guides | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/it/guide` |
| /it/price-drops | 404 | nowhere (typed) | Not changed: target is admin only |
| /it/pricing | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/pricing` |
| /learn | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/knowledge` |
| /legal | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/legal-notice` |
| /logout | 404 | nowhere (typed) | Not changed: no such content on the site |
| /manifest.json | 404 | nowhere (typed) | Not changed: no such content on the site |
| /manifest.webmanifest | 404 | nowhere (typed) | Not changed: no such content on the site |
| /portfolio | 404 | nowhere (typed) | Not changed: no such content on the site |
| /price-drops | 404 | nowhere (typed) | Intentional: admin only or no such page; left as 404 |
| /ranking | 404 | nowhere (typed) | Not changed: no such content on the site |
| /register | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/signup` |
| /report | 404 | nowhere (typed) | Not changed: no such content on the site |
| /risk-assessment | 404 | nowhere (typed) | Intentional: admin only or no such page; left as 404 |
| /rss.xml | 404 | nowhere (typed) | Not changed: no such content on the site |
| /screener | 404 | nowhere (typed) | Not changed: no such content on the site |
| /search | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/` |
| /sign-in | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/login` |
| /sign-up | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/signup` |
| /signin | 404 | nowhere (typed) | Fixed: 308 permanent redirect to `/login` |
| /sitemap-index.xml | 404 | nowhere (typed) | Not changed: no such content on the site |
| /top10 | 404 | nowhere (typed) | Not changed: no such content on the site |
| /watchlist | 404 | nowhere (typed) | Not changed: no such content on the site |

## Redirects seen (working)

| Address | Status | Goes to |
|---|---|---|
| /account | 307 | /login |
| /methodology | 307 | /selection-methodology |
| /plans | 307 | /pricing |

Redirect fixes are in `next.config.mjs` and are not live until a release.
