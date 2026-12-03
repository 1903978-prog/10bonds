import { describe, expect, it } from "vitest";
import { makeSettingsCache } from "./settingsCache";

describe("settings cache", () => {
  it("reads the database once per 10 minutes per key, and never caches a failure", async () => {
    let t = 0, reads = 0, fail = false;
    const c = makeSettingsCache(async (k) => { reads++; if (fail) throw new Error("db down"); return k === "a" ? "1" : null; }, () => t);
    expect(await c.get("a")).toBe("1"); expect(await c.get("a")).toBe("1"); expect(reads).toBe(1);
    expect(await c.get("b")).toBeNull(); expect(await c.get("b")).toBeNull(); expect(reads).toBe(2);   // a missing key is cached too
    t = 10 * 60_000 + 1; expect(await c.get("a")).toBe("1"); expect(reads).toBe(3);
    fail = true; t += 10 * 60_000 + 1;
    await expect(c.get("a")).rejects.toThrow("db down");
    fail = false; expect(await c.get("a")).toBe("1");   // the failure left nothing behind
  });
  it("a value written through put is seen at once", async () => {
    const c = makeSettingsCache(async () => "old", () => 0);
    expect(await c.get("k")).toBe("old"); c.put("k", "new"); expect(await c.get("k")).toBe("new");
  });
});
