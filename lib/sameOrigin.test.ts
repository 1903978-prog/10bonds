import { describe, expect, it } from "vitest";
import { crossSiteWrite } from "./sameOrigin";

describe("crossSiteWrite", () => {
  const host = "10bonds.com";
  it("refuses a browser write that comes from another site", () => {
    expect(crossSiteWrite("POST", "/api/admin/codes", "https://evil.example", host)).toBe(true);
    expect(crossSiteWrite("DELETE", "/api/account/delete", "https://10bonds.com.evil.example", host)).toBe(true);
    expect(crossSiteWrite("POST", "/api/account/newsletter", "null", host)).toBe(true);
    expect(crossSiteWrite("POST", "/api/account/newsletter", "not a url", host)).toBe(true);
  });
  it("edge cases: look-alike hosts, www, case, trailing dot, null", () => {
    expect(crossSiteWrite("POST", "/api/x", "https://evil-10bonds.com", host, "10bonds.com")).toBe(true);
    expect(crossSiteWrite("POST", "/api/x", "https://www.10bonds.com", host)).toBe(true); // www is ours only when CANONICAL_HOST says so
    expect(crossSiteWrite("POST", "/api/x", "HTTPS://10BONDS.COM", "10Bonds.com")).toBe(false);
    expect(crossSiteWrite("post", "/api/x", "https://evil.example", host)).toBe(true);
    expect(crossSiteWrite("POST", "/api/x", "https://10bonds.com.", host)).toBe(true); // origin with a trailing dot, host without
    expect(crossSiteWrite("POST", "/api/x", "https://10bonds.com.", "10bonds.com.")).toBe(false);
    expect(crossSiteWrite("POST", "/api/x", "null", host)).toBe(true);
  });
  it("lets our own pages through, on any of our own hosts", () => {
    expect(crossSiteWrite("POST", "/api/auth/login", "https://10bonds.com", host)).toBe(false);
    expect(crossSiteWrite("POST", "/api/auth/login", "https://www.10bonds.com", "10bonds.com", "10bonds.com")).toBe(false);
    expect(crossSiteWrite("POST", "/api/auth/login", "http://127.0.0.1:3311", "127.0.0.1:3311")).toBe(false);
  });
  it("leaves requests without an Origin alone (Stripe, workers, schedulers)", () => {
    expect(crossSiteWrite("POST", "/api/stripe/webhook", null, host)).toBe(false);
  });
  it("never blocks reads or pages", () => {
    expect(crossSiteWrite("GET", "/api/account/export", "https://evil.example", host)).toBe(false);
    expect(crossSiteWrite("POST", "/login", "https://evil.example", host)).toBe(false);
  });
});
