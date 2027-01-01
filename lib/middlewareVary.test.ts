import { createServer } from "node:http";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "../middleware";
import { keepVaryTokens } from "./keepVary";

const run = (path: string, headers: Record<string, string> = {}) =>
  middleware(new NextRequest(`https://10bonds.com${path}`, { headers: { host: "10bonds.com", ...headers } }));

describe("shared-cache headers", () => {
  it("shares anonymous public pages, /legal-notice included", () => {
    for (const p of ["/", "/legal-notice", "/it", "/terms"]) {
      expect(run(p).headers.get("cache-control")).toContain("s-maxage=300");
      expect(run(p).headers.get("vary")).toContain("Cookie, Referer");
    }
  });
  it("never shares with a cookie, a referer or a query", () => {
    for (const r of [run("/legal-notice", { cookie: "a=1" }), run("/legal-notice", { referer: "https://x.test/" }), run("/legal-notice?lang=it")])
      expect(r.headers.get("cache-control")).not.toContain("s-maxage");
  });
  it("keeps Cookie and Referer when the page handler replaces Vary, and adds nothing otherwise", async () => {
    keepVaryTokens();
    keepVaryTokens(); // safe to call twice
    const server = createServer((req, res) => {
      if (req.url === "/public") res.setHeader("Vary", "Cookie, Referer, Accept-Encoding"); // from middleware
      res.setHeader("Vary", "rsc, next-router-state-tree"); // what Next's app-page handler does
      res.appendHeader("Vary", "Accept-Encoding"); // compression
      res.end();
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const vary = async (p: string) => (await fetch(url + p)).headers.get("vary");
    expect(await vary("/public")).toBe("rsc, next-router-state-tree, Cookie, Referer, Accept-Encoding");
    expect(await vary("/other")).toBe("rsc, next-router-state-tree, Accept-Encoding");
    server.close();
  });
});
