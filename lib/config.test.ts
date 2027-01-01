import { afterEach, describe, expect, it } from "vitest";
import { canonicalOrigin, configProblems, isProduction, liveSolveAllowed, nightGuardOff, readMeterOff, requireConfig, runCommit, seoCrawlBase, siteUrl, siteUrlRaw } from "./config";

// Env-matrix: every helper must equal the inline expression it replaced, for unset, empty and set values.
const KEYS = ["SITE_URL", "CANONICAL_HOST", "SEO_CRAWL_BASE", "PORT", "NODE_ENV", "ALLOW_LIVE_SOLVE", "NIGHT_GUARD", "READ_METER_OFF", "GITHUB_SHA", "FLY_IMAGE_REF", "X_REQ"] as const;
const saved: Record<string, string | undefined> = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const E = process.env as Record<string, string | undefined>; // NODE_ENV is read-only in the Node typings
const setEnv = (o: Record<string, string | undefined>) => { for (const k of KEYS) { if (o[k] === undefined) delete E[k]; else E[k] = o[k]; } };
afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete E[k]; else E[k] = saved[k]; } });
const V = [undefined, "", "a", "https://x.test/", "https://x.test", "1", "off", "production", "development", "3100"];

describe("lib/config equals the old inline reads", () => {
  it("site address, canonical origin, crawl base", () => {
    for (const a of V) for (const b of V) {
      setEnv({ SITE_URL: a, CANONICAL_HOST: a, SEO_CRAWL_BASE: b, PORT: b });
      expect(siteUrlRaw()).toBe(process.env.SITE_URL ?? "https://10bonds.fly.dev");
      expect(siteUrl()).toBe((process.env.SITE_URL ?? "https://10bonds.fly.dev").replace(/\/$/, ""));
      expect(canonicalOrigin()).toBe(`https://${process.env.CANONICAL_HOST || "10bonds.com"}`);
      expect(seoCrawlBase()).toBe((process.env.SEO_CRAWL_BASE ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`).replace(/\/$/, ""));
    }
  });
  it("flags and commit", () => {
    for (const a of V) for (const b of V) {
      setEnv({ NODE_ENV: a, ALLOW_LIVE_SOLVE: b, NIGHT_GUARD: a, READ_METER_OFF: b, GITHUB_SHA: a, FLY_IMAGE_REF: b });
      expect(isProduction()).toBe(process.env.NODE_ENV === "production");
      expect(liveSolveAllowed()).toBe(process.env.NODE_ENV !== "production" || process.env.ALLOW_LIVE_SOLVE === "1");
      expect(nightGuardOff()).toBe(process.env.NIGHT_GUARD === "off");
      expect(readMeterOff()).toBe(process.env.READ_METER_OFF === "1");
      expect(runCommit()).toBe(process.env.GITHUB_SHA ?? process.env.FLY_IMAGE_REF ?? null);
    }
  });
  it("reads lazily (a value set after import is seen)", () => {
    setEnv({});
    expect(nightGuardOff()).toBe(false);
    process.env.NIGHT_GUARD = "off";
    expect(nightGuardOff()).toBe(true);
  });
});

describe("requireConfig and configProblems", () => {
  it("requireConfig names the missing variable and never a value", () => {
    setEnv({});
    expect(() => requireConfig("X_REQ")).toThrow(/X_REQ/);
    process.env.X_REQ = "";
    expect(() => requireConfig("X_REQ")).toThrow(/X_REQ/);
    process.env.X_REQ = "secret-value";
    expect(requireConfig("X_REQ")).toBe("secret-value");
    delete process.env.X_REQ;
    try { requireConfig("X_REQ"); } catch (e) { expect(String(e)).not.toContain("secret-value"); }
  });
  it("configProblems never throws and lists bad values without printing them", () => {
    setEnv({});
    expect(configProblems()).toEqual([]);
    setEnv({ SITE_URL: "not-a-url", PORT: "abc", SEO_CRAWL_BASE: "ftp://x" });
    const p = configProblems();
    expect(p).toHaveLength(3);
    expect(p.join(" ")).not.toContain("not-a-url");
  });
});
