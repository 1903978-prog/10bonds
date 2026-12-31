import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { rankBonds } from "./ranking";
import { expectedLoss, bondLossChance, listLossChance } from "./expectedLoss";
import { issuerClass } from "./issuerClassify";
import type { PublicBond } from "./types";

// Behaviour guard for the import-cycle refactor (31 Dec 2026): the hash below was taken on origin/main BEFORE the change (same fixture, same code path)
// and must still match. It covers the ranking, the loss model, the sovereign table and the issuer classifier together.
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const GR = ["AAA", "AA", "A", "BBB", "BB", "B", null];
const NAMES = ["Republic of Italy", "Bundesrepublik Deutschland", "French Republic", "KfW", "Axa SA", "Enel Finance N.V.", "Air France-KLM", "Region of Lombardy", "Unedic", "Allianz SE"];
const universe = (seed: number): PublicBond[] => {
  const r = rng(seed);
  return Array.from({ length: 120 }, (_, i) => ({
    isin: `H${seed}-${i}`, name: `n${i}`, issuer: i % 3 === 0 ? NAMES[i % NAMES.length] : `issuer${i % 50}`, country: ["IT", "FR", "DE", "Spain", null][i % 5], currency: "EUR", coupon: null, maturity: null,
    ratingSp: GR[Math.floor(r() * GR.length)], ratingMoodys: null, ratingFitch: null, ratingResolved: null,
    grossYtm: Math.round((1 + r() * 9) * 100) / 100, modifiedDuration: Math.round((0.5 + r() * 14) * 100) / 100, ytmAsOf: null,
  }));
};

function fingerprint(): string {
  const parts: unknown[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    const bonds = universe(seed);
    for (const d of [2, 5, 9]) for (const t of [2, 4, 6]) for (const risk of [3, 6, 10]) parts.push(rankBonds(bonds, d, t, 10, risk));
    parts.push(bonds.map((b) => issuerClass(b)));
  }
  for (let n = 0; n < 18; n++) for (const y of [0.5, 1, 4, 8, 16, 25]) parts.push([expectedLoss(n, y), expectedLoss(n, y, 0.75, true), bondLossChance(n, y, true)]);
  parts.push(listLossChance([1, 2.5, 40]));
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

describe("architecture refactor changes no behaviour", () => {
  it("ranking + loss model + classifier fingerprint equals the one taken before the refactor", () => {
    expect(fingerprint()).toBe("e272279628febae012ea4c7809b58777e1b96b05dd6891cb8c88c99077a175cf");
  });
});
