import { describe, expect, it, vi } from "vitest";
import { makeBuffer, onWindowRefresh, runWindow, CACHE_MS, WINDOW_MS } from "./idleWindow";

describe("idle window", () => {
  it("trusts a cache longer than the window, so the window always renews it first", () => {
    expect(CACHE_MS).toBeGreaterThan(WINDOW_MS);
  });
  it("buffers writes until the window, and nothing is lost when a write fails", async () => {
    const written: number[][] = [];
    let fail = true;
    const b = makeBuffer<number>(async (items) => { if (fail) throw new Error("db down"); written.push(items); });
    b.push(1); b.push(2);
    expect(written.length).toBe(0);                      // a request writes nothing
    await runWindow();                                   // the window tries and fails: items are kept
    expect(b.size()).toBe(2);
    fail = false; b.push(3);
    await runWindow();
    expect(written).toEqual([[1, 2, 3]]);
    expect(b.size()).toBe(0);
  });
  it("a full buffer is written at once and a failing refresher does not stop the others", async () => {
    const written: number[][] = [];
    const b = makeBuffer<number>(async (items) => { written.push(items); }, 3);
    b.push(1); b.push(2); b.push(3);
    await b.flush();
    expect(written.flat()).toEqual([1, 2, 3]);
    const ran = vi.fn();
    onWindowRefresh(async () => { throw new Error("x"); });
    onWindowRefresh(async () => { ran(); });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await runWindow();
    spy.mockRestore();
    expect(ran).toHaveBeenCalled();
  });
});
