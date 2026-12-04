import { describe, expect, it } from "vitest";
import { makeSettingsCache } from "./settingsCache";

describe("settings cache", () => {
  it("reads the database once per 2.5 hours per key, and never caches a failure", async () => {
    let t = 0, reads = 0, fail = false;
    const c = makeSettingsCache(async (k) => { reads++; if (fail) throw new Error("db down"); return k === "a" ? "1" : null; }, () => t);
    expect(await c.get("a")).toBe("1"); expect(await c.get("a")).toBe("1"); expect(reads).toBe(1);
    expect(await c.get("b")).toBeNull(); expect(await c.get("b")).toBeNull(); expect(reads).toBe(2);   // a missing key is cached too
    t = 150 * 60_000 + 1; expect(await c.get("a")).toBe("1"); expect(reads).toBe(3);
    fail = true; t += 150 * 60_000 + 1;
    await expect(c.get("a")).rejects.toThrow("db down");
    fail = false; expect(await c.get("a")).toBe("1");   // the failure left nothing behind
  });
  it("a value written through put is seen at once", async () => {
    const c = makeSettingsCache(async () => "old", () => 0);
    expect(await c.get("k")).toBe("old"); c.put("k", "new"); expect(await c.get("k")).toBe("new");
  });
  it("refreshAll renews every key and keeps the old value when a read fails", async () => {
    let v = "1", fail = false, reads = 0;
    const c = makeSettingsCache(async () => { reads++; if (fail) throw new Error("db down"); return v; }, () => 0);
    await c.get("a"); v = "2"; await c.refreshAll(); expect(await c.get("a")).toBe("2");
    v = "3"; fail = true; await c.refreshAll(); expect(await c.get("a")).toBe("2"); expect(reads).toBe(3);
  });
});
