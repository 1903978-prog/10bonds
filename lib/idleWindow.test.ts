import { describe, expect, it, vi } from "vitest";
import { makeBuffer, onWindowRefresh, runWindow, CACHE_MS, WINDOW_MS } from "./idleWindow";

describe("idle window", () => {
  it("trusts a cache longer than the window, so the window always renews it first", () => {
    expect(CACHE_MS).toBeGreaterThan(WINDOW_MS);
  });
  it("buffers writes until the window, and nothing is lost when a write fails", async () => {
    const written: number[] = [];
    let failOn: number | null = 2;
    const b = makeBuffer<number>(async (i) => { if (i === failOn) throw new Error("db down"); written.push(i); });
    b.push(1); b.push(2); b.push(3);
    expect(written.length).toBe(0);                      // a request writes nothing
    await runWindow();                                   // item 1 is written, item 2 fails: 2 and 3 stay, 1 is never written twice
    expect(written).toEqual([1]);
    expect(b.size()).toBe(2);
    failOn = null;
    await runWindow();
    expect(written).toEqual([1, 2, 3]);
    expect(b.size()).toBe(0);
  });
  it("drop removes the waiting items of one visitor", async () => {
    const written: string[] = [];
    const b = makeBuffer<string>(async (i) => { written.push(i); });
    b.push("a1"); b.push("b1"); b.push("a2");
    await b.drop((i) => i.startsWith("a"));
    await b.flush();
    expect(written).toEqual(["b1"]);
  });
  it("a full buffer is written at once and a failing refresher does not stop the others", async () => {
    const written: number[] = [];
    const b = makeBuffer<number>(async (i) => { written.push(i); }, 3);
    b.push(1); b.push(2); b.push(3);
    await b.flush();
    expect(written).toEqual([1, 2, 3]);
    const ran = vi.fn();
    onWindowRefresh(async () => { throw new Error("x"); });
    onWindowRefresh(async () => { ran(); });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await runWindow();
    spy.mockRestore();
    expect(ran).toHaveBeenCalled();
  });
});
