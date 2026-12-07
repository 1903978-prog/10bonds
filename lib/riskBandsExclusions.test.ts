import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicBond } from "./types";
import { defaultBands } from "./riskBands";
import { excludedBy } from "./blacklist";

// A stored position (like #13 on Short, EUR 100k) and a customer's exclusions (Livio, 07 Dec 2026): an exclusion that touches none of the 10 bonds
// must leave the stored list and its figures exactly as they are; one that touches a bond must never return that list.
const bond = (i: number, issuer: string): PublicBond => ({ isin: `XS${i}`, issuer, name: `${issuer} 2029`, grossYtm: 4.4, modifiedDuration: 2, ratingSp: "BBB", ratingResolved: "BBB" }) as unknown as PublicBond;
const held = Array.from({ length: 10 }, (_, i) => bond(i, `Issuer ${i}`));
const extra = bond(50, "Deutsche Wohnen");
const stored = { k: 13, min: 3.6, max: 3.9, status: "ok", isins: held.map((b) => b.isin), ytm: 4.383, el: 0.138, avgRisk: 4, avgDur: 2, optimal: true };

vi.mock("./riskBandsStore", () => ({ loadBandConfig: async () => ({ bands: defaultBands(), perCell: 30 }) }));
vi.mock("./riskBandsServe", async (orig) => ({ ...(await orig<typeof import("./riskBandsServe")>()), servedBands: async () => ({ stored: { bands: Array.from({ length: 30 }, (_, i) => (i === 12 ? stored : i === 13 ? { ...stored, k: 14, isins: ["XS99", ...held.slice(1).map((b) => b.isin)] } : { ...stored, k: i + 1, status: "none", isins: [] })) }, stale: staleFlag.on, src: { bonds: [], source: "live", asOf: "" }, cfg: {}, key: "k" }) }));
const staleFlag = { on: false };
const liveSteps: { current: unknown[] } = { current: [] };
const livePools: string[][] = [];
vi.mock("./riskBandsLive", async (orig) => ({
  ...(await orig<typeof import("./riskBandsLive")>()),
  cachedLive: () => null,
  rememberLive: () => {},
  liveBand: async function* (pool: PublicBond[]) { livePools.push(pool.map((b) => b.isin)); for (const st of liveSteps.current as { sel?: unknown }[]) yield st.sel === "pool" ? { ...st, sel: pool.slice(0, 5).map((b) => ({ b })) } : st; },
}));
vi.mock("./sliderSnapshot", () => ({ snapshotHolding: async () => null }));

const data = { bonds: [...held, extra], source: "live" as const, asOf: "07 Dec 2026" };
const filter = { currency: "EUR", size: "100k" } as never;
const ask = async (excl: { kind: "bond" | "issuer"; value: string; label: string }[]) => {
  const { bandStored } = await import("./riskBandsAnswer");
  const skip = excludedBy(excl);
  return bandStored(data, filter, 2, 13, skip, skip ? "u1:x" : "");
};
beforeEach(() => { staleFlag.on = false; vi.clearAllMocks(); liveSteps.current = []; livePools.length = 0; });

describe("bandStored with customer exclusions", () => {
  it("no exclusions: the stored list", async () => {
    const r = await ask([]);
    expect(r?.kind).toBe("list");
  });
  it("an unrelated issuer exclusion (Deutsche Wohnen): the same 10 bonds and figures, nothing solved live", async () => {
    const r = await ask([{ kind: "issuer", value: "Deutsche Wohnen", label: "Deutsche Wohnen" }]);
    expect(r?.kind).toBe("list");
    if (r?.kind !== "list") return;
    expect(r.results.map((x) => x.isin)).toEqual(held.map((b) => b.isin));
    expect(r.meta).toMatchObject({ ytm: 4.383, el: 0.138, source: "stored", optimal: true });
  });
  it("an excluded issuer that the list holds: the stored list is not returned", async () => {
    expect(await ask([{ kind: "issuer", value: "Issuer 3", label: "Issuer 3" }])).toBeNull();
  });
  it("an excluded bond that the list holds: the stored list is not returned", async () => {
    expect(await ask([{ kind: "bond", value: "XS7", label: "XS7" }])).toBeNull();
  });
  it("an unrelated bond exclusion keeps the list", async () => {
    const r = await ask([{ kind: "bond", value: "XS50", label: "XS50" }]);
    expect(r?.kind).toBe("list");
  });
  it("a position that has no list at all stays 'none', never made up", async () => {
    const { bandStored } = await import("./riskBandsAnswer");
    const skip = excludedBy([{ kind: "issuer", value: "Deutsche Wohnen", label: "x" }]);
    expect(await bandStored(data, filter, 2, 5, skip, "u1:x")).toMatchObject({ kind: "none" });
  });
});

describe("bandLiveOnce (the same pool the stream uses)", () => {
  const live = async (excl: { kind: "bond" | "issuer"; value: string; label: string }[]) => {
    const { bandLiveOnce } = await import("./riskBandsAnswer");
    const skip = excludedBy(excl);
    return bandLiveOnce(data, filter, 2, 13, skip, "u1:x");
  };
  it("solves only on bonds that pass every exclusion", async () => {
    liveSteps.current = [{ phase: "done", sel: "pool", stat: {}, optimal: true, out: [], in: [] }];
    const r = await live([{ kind: "issuer", value: "Issuer 3", label: "Issuer 3" }]);
    expect(livePools[0]).not.toContain("XS3");
    expect(r.kind).toBe("list");
    if (r.kind === "list") expect(r.results.map((x) => x.isin)).not.toContain("XS3");
  });
  it("nothing found: an honest 'none', no portfolio made up", async () => {
    liveSteps.current = [];
    expect(await live([{ kind: "issuer", value: "Issuer 3", label: "Issuer 3" }])).toMatchObject({ kind: "none" });
  });
  it("an unaffected stored list never reaches the live search", async () => {
    const r = await ask([{ kind: "issuer", value: "Deutsche Wohnen", label: "Deutsche Wohnen" }]);
    expect(r?.kind).toBe("list");
    expect(livePools).toHaveLength(0);
  });
});

describe("a stored list with a matured bond (stale list) and exclusions", () => {
  const ask14 = async (excl: { kind: "bond" | "issuer"; value: string; label: string }[]) => {
    const { bandStored } = await import("./riskBandsAnswer");
    const skip = excludedBy(excl);
    return bandStored(data, filter, 2, 14, skip, "u1:x");
  };
  it("an unrelated exclusion still gets the stale list, same as a customer without exclusions", async () => {
    const plain = await ask14([]);
    const r = await ask14([{ kind: "issuer", value: "Nobody", label: "Nobody" }]);
    expect(plain?.kind).toBe("list");
    expect(r?.kind).toBe("list");
    if (plain?.kind === "list" && r?.kind === "list") expect(r.results.map((x) => x.isin)).toEqual(plain.results.map((x) => x.isin));
  });
  it("an excluded issuer is never in the stale list (including the top-up bond)", async () => {
    const r = await ask14([{ kind: "issuer", value: "Deutsche Wohnen", label: "Deutsche Wohnen" }]);
    if (r?.kind === "list") expect(r.results.map((x) => x.isin)).not.toContain("XS50");
  });
});

describe("a stored set that is out of date shows the bonds' current figures (slider, tiles and list agree)", () => {
  it("list answer and slider position use the same return when the set is stale", async () => {
    staleFlag.on = true;
    const { bandStored } = await import("./riskBandsAnswer");
    const { positionsOfBands } = await import("./riskBandsServe");
    const r = await bandStored(data, filter, 2, 13, null, "");
    expect(r?.kind).toBe("list");
    if (r?.kind !== "list") return;
    const mean = r.results.reduce((a, x) => a + (x.grossYtm ?? 0), 0) / r.results.length;
    expect(r.meta.ytm).toBeCloseTo(4.4, 2);
    expect(Math.abs(r.meta.ytm - mean)).toBeLessThan(0.01);
    expect(r.meta).toMatchObject({ stale: true, el: 0.138 });
    const pos = positionsOfBands({ stored: { bands: [stored as never] }, stale: true, src: data, cfg: {} as never, key: "k" } as never);
    expect(pos[0].ytm).toBe(r.meta.ytm);
  });
  it("a fresh set keeps its stored figures untouched", async () => {
    const { bandStored } = await import("./riskBandsAnswer");
    const r = await bandStored(data, filter, 2, 13, null, "");
    if (r?.kind === "list") expect(r.meta.ytm).toBe(4.383);
  });
});
