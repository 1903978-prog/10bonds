import { describe, expect, it } from "vitest";
import { keptCheck } from "./keptCheck";

describe("keptCheck", () => {
  it("keeps the answer for the same key, shares a running call, and expires after the time limit", async () => {
    let t = 0, runs = 0;
    const get = keptCheck<number>(600_000, () => t);
    const compute = async () => ++runs;
    expect(await Promise.all([get("a", compute), get("a", compute)])).toEqual([1, 1]); // shared run
    expect(await get("a", compute)).toBe(1);        // kept
    t = 599_999; expect(await get("a", compute)).toBe(1);
    t = 600_000; expect(await get("a", compute)).toBe(2); // same key, but too old: a rating-only change is seen
    expect(await get("b", compute)).toBe(3);        // new key recomputes at once
  });
});
