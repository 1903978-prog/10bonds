import { describe, expect, it } from "vitest";
import { serialByKey } from "./serialByKey";

describe("serialByKey", () => {
  it("never runs two jobs of one key at the same time (the count-then-insert race)", async () => {
    let running = 0, peak = 0, rows = 0;
    const job = async () => { running++; peak = Math.max(peak, running); const seen = rows; await new Promise((r) => setTimeout(r, 5)); if (seen < 10) rows++; running--; return rows; };
    await Promise.all(Array.from({ length: 25 }, () => serialByKey("user:1", job)));
    expect(peak).toBe(1);
    expect(rows).toBe(10); // a limit of 10 holds even when 25 requests arrive together
  });
  it("lets different keys run side by side", async () => {
    let running = 0, peak = 0;
    const job = async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 10)); running--; };
    await Promise.all([serialByKey("a", job), serialByKey("b", job)]);
    expect(peak).toBe(2);
  });
  it("a failing job does not block the next one, and its error still reaches its caller", async () => {
    const bad = serialByKey("k", async () => { throw new Error("boom"); });
    const good = serialByKey("k", async () => "ok");
    await expect(bad).rejects.toThrow("boom");
    expect(await good).toBe("ok");
  });
});
