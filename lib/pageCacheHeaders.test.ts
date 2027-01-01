import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

// The HTML cache rules per path pattern (set in middleware.ts; next.config.mjs headers cannot override them).
const SHARED = "public, max-age=0, s-maxage=300, stale-while-revalidate=600";
const PRIVATE = "private, no-cache, max-age=0";
const cc = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  middleware(new NextRequest(`https://10bonds.com${path}`, { method, headers })).headers.get("cache-control");

describe("page cache headers", () => {
  it.each(["/", "/it", "/fr/guides/x", "/de", "/pricing", "/about", "/knowledge", "/knowledge/bonds/x", "/bonds/AT0000383864", "/terms", "/privacy", "/cookies"])(
    "a first-time anonymous GET of %s may be kept by a shared cache for a short time", (p) => expect(cc(p)).toBe(SHARED));

  it.each(["/", "/pricing", "/bonds/AT0000383864"])("%s is never shared-cached with a cookie, a referer or a query", (p) => {
    expect(cc(p, { cookie: "tb_lang=it" })).toBe(PRIVATE);
    expect(cc(p, { referer: "https://example.org/" })).toBe(PRIVATE);
    expect(cc(`${p}?intro=1`)).toBe(PRIVATE);
    expect(cc(p, {}, "POST")).not.toBe(SHARED);
  });

  it.each(["/", "/pricing", "/account"])("a signed-in request for %s gets no shared-cache header", (p) =>
    expect(cc(p, { cookie: "tb_session=abc" }) ?? "").not.toContain("s-maxage"));

  // No header from the middleware: Next's own no-store for per-request pages and the API routes' own headers stay.
  it.each(["/admin", "/admin/seo", "/account", "/login", "/signup", "/forgot-password", "/reset-password", "/redeem", "/pro", "/api/health/version", "/embed/yields"])(
    "%s is left alone", (p) => expect(cc(p)).toBeNull());

  it.each(["/isin-search", "/widget", "/report/DE000ACMA031", "/risk-assessment"])("%s is not shared-cached", (p) => expect(cc(p)).toBe(PRIVATE));
});
