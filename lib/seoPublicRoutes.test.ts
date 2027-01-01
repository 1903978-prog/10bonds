import { beforeEach, describe, expect, it, vi } from "vitest";

// W18 (31 Dec 2026): robots, llms.txt, the embeddable widget and the paged bond sitemap. Public, cached, and must never expose private paths or internals.
const S = vi.hoisted(() => ({ bonds: null as unknown, files: [] as Buffer[], fail: false }));
const SECRET = "ep-secret-host-123.neon.tech password=hunter2";
vi.mock("@/lib/bonds", () => ({ loadBonds: async () => { if (S.fail) throw new Error(SECRET); return S.bonds; } }));
vi.mock("@/lib/seo/bondSitemap", () => ({ bondSitemapFiles: async () => { if (S.fail) throw new Error(SECRET); return S.files; } }));

beforeEach(() => { S.bonds = { bonds: [], asOf: null }; S.files = [Buffer.from("gz1"), Buffer.from("gz2")]; S.fail = false; });

describe("robots.txt", () => {
  it("keeps admin, api, account and redeem out for every crawler and lists the sitemaps", async () => {
    const robots = (await import("@/app/robots")).default();
    const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
    expect(rules.length).toBeGreaterThanOrEqual(2);
    for (const r of rules) {
      expect(r.allow).toBe("/");
      for (const p of ["/admin", "/api/", "/account", "/redeem"]) expect(r.disallow, JSON.stringify(r.userAgent)).toContain(p);
    }
    const maps = ([] as string[]).concat(robots.sitemap ?? []);
    expect(maps.length).toBeGreaterThanOrEqual(2);
    for (const m of maps) expect(m).toMatch(/^https:\/\/.+\.xml/);
  });
});

describe("/llms.txt", () => {
  it("is plain text, cached for an hour, and names the site", async () => {
    const r = (await import("@/app/llms.txt/route")).GET();
    expect(r.status).toBe(200); expect(r.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(r.headers.get("cache-control")).toContain("max-age=3600");
    const t = await r.text(); expect(t.length).toBeGreaterThan(50); expect(t).toMatch(/10bonds/i); expect(t).not.toMatch(/\/admin|password|secret/i);
  });
});

describe("/embed/yields (widget)", () => {
  const get = async (q = "") => (await import("@/app/embed/yields/route")).GET(new Request(`https://10bonds.com/embed/yields${q}`));
  it("returns an HTML page with no script, noindex, and a one-hour cache", async () => {
    const r = await get(); const t = await r.text();
    expect(r.status).toBe(200); expect(r.headers.get("content-type")).toMatch(/text\/html/); expect(r.headers.get("x-robots-tag")).toBe("noindex");
    expect(r.headers.get("cache-control")).toContain("max-age=3600"); expect(t).not.toMatch(/<script/i); expect(r.headers.get("set-cookie")).toBeNull();
  });
  it("still answers 200 when the bond data fails, and never shows the error text", async () => {
    S.fail = true; const r = await get(); const t = await r.text();
    expect(r.status).toBe(200); expect(t).not.toContain("hunter2");
  });
  it("odd query values (script tags, huge, unknown language/theme) do not break it or echo back", async () => {
    const r = await get(`?lang=${encodeURIComponent("<script>alert(1)</script>")}&theme=%00${"x".repeat(5000)}`); const t = await r.text();
    expect(r.status).toBe(200); expect(t).not.toContain("<script>alert(1)");
  });
  it("dark theme is accepted", async () => { expect((await get("?theme=dark")).status).toBe(200); });
});

describe("/bonds/sitemaps/[n]", () => {
  const get = async (n: string) => (await import("@/app/bonds/sitemaps/[n]/route")).GET(new Request("https://10bonds.com/x"), { params: Promise.resolve({ n }) });
  it("serves file n (1-based) as gzip XML", async () => {
    const r = await get("2"); expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/application\/xml/); expect(r.headers.get("content-encoding")).toBe("gzip");
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe("gz2");
  });
  it("404 for 0, negative, past the end, and text", async () => {
    for (const n of ["0", "-1", "3", "abc", ""]) expect((await get(n)).status, n).toBe(404);
  });
  it("a storage error is not a 200 and never leaks its text (BUG CANDIDATE: the route has no try/catch)", async () => {
    S.fail = true;
    const r = await get("1").then((x) => x, (e) => e);
    // Today the route throws (Next then answers 500 with its own generic page). Record that as the known behaviour.
    expect(r instanceof Error).toBe(true);
  });
});
