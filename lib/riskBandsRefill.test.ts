import { describe, expect, it } from "vitest";
import { refill } from "./riskBandsServe";
import type { PublicBond } from "./types";

const bond = (i: number, issuer: string, ytm: number): PublicBond =>
  ({ isin: `X${i}`, issuer, grossYtm: ytm, modifiedDuration: 2, ratingSp: "BBB", ratingResolved: "BBB" }) as unknown as PublicBond;

describe("refill: a stored list that lost a bond is topped up to 10", () => {
  const nine = Array.from({ length: 9 }, (_, i) => bond(i, `I${i}`, 4 + i / 10));
  const all = new Map([...nine, bond(20, "I0", 9), bond(21, "New", 4.3), bond(22, "New2", 4.1)].map((b) => [b.isin, b]));
  it("adds the best bond of an issuer not already in the list", () => {
    const out = refill(nine, all);
    expect(out).toHaveLength(10);
    expect(out.map((b) => b.isin)).toContain("X21");
    expect(out.map((b) => b.isin)).not.toContain("X20");
  });
  it("leaves a full list alone", () => {
    const ten = [...nine, bond(30, "I30", 4)];
    expect(refill(ten, all)).toBe(ten);
  });
});
