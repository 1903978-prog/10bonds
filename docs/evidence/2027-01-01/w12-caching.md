# W12: HTML caching on 10bonds.com (measured 01 Jan 2027, before any change)

Measured with `curl -s -D - -o /dev/null <url>` (GET, no cookie, no referer, no query).

| Path | Status | cache-control |
|---|---|---|
| `/`, `/pricing`, `/it`, `/about`, `/knowledge` | 200 | `public, max-age=0, s-maxage=300, stale-while-revalidate=600` |
| `/knowledge/bond-yield-calculator`, `/knowledge/government-bond-yield-curves` | 200 | same |
| `/it/calcolatori/curva-rendimenti-titoli-di-stato`, `/bonds/AT0000383864` | 200 | same |
| `/` with any cookie, or with a referer | 200 | `private, no-cache, max-age=0` |
| `/widget`, `/isin-search`, `/legal-notice` | 200 | `private, no-cache, max-age=0` |
| `/login` | 200 | `private, no-cache, no-store, max-age=0, must-revalidate` |
| `/account`, `/admin` | 307 | same as `/login` |
| `/api/health/version` | 200 | `no-store` |
| `/sitemap.xml` | 200 | `public, max-age=300, s-maxage=3600, stale-while-revalidate=86400` |
| HEAD `/` (`curl -sI`) | 200 | `private, no-cache, max-age=0` |

## Finding
- The audit point "public page HTML is no-store" is not true for anonymous GETs: they are already shared-cacheable (`middleware.ts`). `curl -I` sends HEAD, which gets the private header, so it misleads.
- No header change made. `middleware.ts` sets Cache-Control for every signed-out page and overrides `next.config.mjs` headers; it was out of scope for this task.
- Pages are rendered per request (script nonce and cookies read in `app/layout.tsx`), so ISR / `revalidate` is not possible without changing the content security policy design. Published data reaches visitors after at most 300 s (+600 s stale).
- `lib/pageCacheHeaders.test.ts` now locks the rules per path pattern.

## Open
- The live `Vary` header does not contain `Cookie, Referer` although `middleware.ts` sets it (Next replaces it). Do not put a CDN in front before this is fixed. A browser may also reuse its anonymous copy for up to 600 s (stale-while-revalidate) right after sign-in (not tested in a browser).
- The responses show only Fly headers: no CDN edge cache was seen, so `s-maxage` has no effect today.
- `/legal-notice` is a public page missing from the shared-cache list (needs a `middleware.ts` edit).
