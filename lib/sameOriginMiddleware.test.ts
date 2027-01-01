import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";

const req = (method: string, path: string, headers: Record<string, string>) => new NextRequest(`https://10bonds.com${path}`, { method, headers: { host: "10bonds.com", ...headers } });

describe("middleware wiring of the cross-site guard", () => {
  it("answers 403 before any route for a foreign-Origin write", async () => {
    const res = middleware(req("POST", "/api/admin/codes", { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Cross-site request refused");
  });
  it("lets the same write through without Origin or from our own origin", () => {
    expect(middleware(req("POST", "/api/stripe/webhook", {})).status).toBe(200);
    expect(middleware(req("POST", "/api/auth/login", { origin: "https://10bonds.com" })).status).toBe(200);
  });
});
