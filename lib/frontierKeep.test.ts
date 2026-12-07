import { describe, expect, it } from "vitest";
import { frontierKeep } from "./frontierPoints";
import { publicPositions } from "./riskBandsServe";
import type { SliderPosition } from "./sliderPortfolios";

const pt = (id: string, el: number, ytm: number) => ({ id, expectedLoss: el, ytm });
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("frontierKeep: one return per loss, return rising with loss", () => {
  it("same loss, different yield: only the higher yield stays", () => {
    expect(ids(frontierKeep([pt("a", 0.056, 3.66), pt("b", 0.056, 3.68)]))).toEqual(["b"]);
  });
  it("same loss and yield: one deterministic representative (the first)", () => {
    expect(ids(frontierKeep([pt("a", 0.1, 4), pt("b", 0.1, 4)]))).toEqual(["a"]);
    expect(ids(frontierKeep([pt("a", 0.1, 4), pt("b", 0.1, 4)]))).toEqual(["a"]);
  });
  it("higher loss with lower yield is removed", () => {
    expect(ids(frontierKeep([pt("a", 0.1, 4), pt("b", 0.2, 3.9), pt("c", 0.3, 4.5)]))).toEqual(["a", "c"]);
  });
  it("higher loss with the same yield is removed", () => {
    expect(ids(frontierKeep([pt("a", 0.1, 4), pt("b", 0.2, 4)]))).toEqual(["a"]);
  });
  it("points in the wrong order come out sorted by loss", () => {
    expect(ids(frontierKeep([pt("c", 0.3, 5), pt("a", 0.1, 4), pt("b", 0.2, 4.5)]))).toEqual(["a", "b", "c"]);
  });
  it("an already valid frontier keeps its figures and order", () => {
    const v = [pt("a", 0.1, 4), pt("b", 0.2, 4.5), pt("c", 0.3, 5)];
    expect(frontierKeep(v)).toEqual(v);
  });
  it("a repeated point stays once; points without figures are left out", () => {
    expect(ids(frontierKeep([pt("a", 0.1, 4), pt("a2", 0.1, 4), { id: "n", expectedLoss: null, ytm: null }]))).toEqual(["a"]);
  });
  it("invariant: strictly rising in both, unique loss, nothing dominated", () => {
    const raw = Array.from({ length: 200 }, (_, i) => pt(`p${i}`, Math.round(((i * 37) % 53) * 7) / 1000, Math.round((3 + ((i * 17) % 41) / 10) * 100) / 100));
    const out = frontierKeep(raw);
    out.forEach((p, i) => {
      if (i) { expect(p.expectedLoss).toBeGreaterThan(out[i - 1].expectedLoss!); expect(p.ytm).toBeGreaterThan(out[i - 1].ytm!); }
      expect(raw.some((q) => q !== p && q.expectedLoss! <= p.expectedLoss! && q.ytm! >= p.ytm! && (q.expectedLoss! < p.expectedLoss! || q.ytm! > p.ytm!))).toBe(false);
    });
  });
  it("different currency or horizon sets are filtered independently", () => {
    const eur = [pt("e1", 0.1, 4), pt("e2", 0.2, 4.2)], usd = [pt("u1", 0.05, 6), pt("u2", 0.3, 5.5)];
    expect(ids(frontierKeep(eur))).toEqual(["e1", "e2"]);
    expect(ids(frontierKeep(usd))).toEqual(["u1"]);
  });
});

describe("publicPositions keeps each portfolio's own band after filtering", () => {
  const sp = (k: number, el: number, ytm: number): SliderPosition => ({ position: k, target: null, query: { ytm, risk: 10, guard: true, band: k }, ytm, expectedLoss: el, avgRisk: 5, worstRisk: 5, isins: [`I${k}`], sameAs: null, unavailable: false, slot: k });
  it("renumbers 1..n by loss; slot, query.band and bond list point at the original portfolio", () => {
    const out = publicPositions([sp(1, 0.2, 4.5), sp(2, 0.1, 4), sp(3, 0.15, 3.9), sp(4, 0.2, 4.4)]);
    expect(out.map((p) => p.position)).toEqual([1, 2]);
    expect(out.map((p) => p.slot)).toEqual([2, 1]);
    expect(out.map((p) => p.query?.band)).toEqual([2, 1]);
    expect(out.map((p) => p.isins[0])).toEqual(["I2", "I1"]);
  });
});
