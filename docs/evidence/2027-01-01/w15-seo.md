# W15: sitemap, hreflang, canonical and guide link graph (01 Jan 2027)

## Live check (https://10bonds.com, anonymous, sequential, before this change)
- `/sitemap.xml`: HTTP 200, 255 URLs, no duplicates, 180 with lastmod.
- Page `<head>`: 10 sample pages plus every version they name (28 requests). All 200, canonical equal to the page, every hreflang returned by the other version. Samples: `/`, `/knowledge`, `/knowledge/yield-to-maturity`, `/knowledge/bond-yield-calculator`, `/it/sapere`, `/it/guide/prezzo-secco-tel-quel-rateo`, `/fr/guides/rendement-net-obligation`, `/de/ratgeber/anleihe-rendite-nach-steuern`, `/de/rechner/anleihen-rendite-berechnen`, `/it/broker-obbligazioni`.
- Sitemap alternates did not match the heads: 6 one-way links (`/knowledge` and the English calculator named it/fr/de, which did not name English back); IT/FR/DE guide entries had no English version and English guide entries had none at all.

## Fixed in code (not deployed)
- `app/sitemap.ts`: English is named by the it/fr/de hubs and calculators; guide entries carry the same language set as the page head.
- Lastmod: 9 text pages dated from `lib/seo/staticLastmod.ts` (hash-guarded); `/it`, `/fr`, `/de` use the bond data date.
- Still without lastmod on purpose: `/`, `/pricing`, `/ranking-methodology` (content also from the database). Hubs, calculators, yield-curve and broker pages were not changed.

## Finding, not changed (content decision)
11 seed guides are linked from their language's guide list but from no other guide: the "ETF or single bonds", "bond or deposit account", "compare bonds in 2026" and "French government bonds" families. The test uses the seed articles, not the live database rows.
