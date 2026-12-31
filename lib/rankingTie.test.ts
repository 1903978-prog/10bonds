import { describe, expect, it } from "vitest";
import { SAMPLE_BONDS } from "./sample-bonds";
import { rankBonds } from "./ranking";

// Exact ties in the swap search: a move is taken only when it is strictly better, so of several identical candidates the first in pool order wins.
// A change to `c <= move.c` would pick the last one and fail here.
describe("ranking swap search, exact ties", () => {
  it("takes the first of two identical candidates", () => {
    const tpl = SAMPLE_BONDS[0];
    const mk = (i: number, issuer: string, rating: string, ytm: number) => ({ ...tpl, isin: "XS" + String(i).padStart(10, "0"), issuer, ratingSp: rating, ratingMoodys: null, ratingFitch: null, lrScore: null, grossYtm: ytm, modifiedDuration: 5 });
    const bonds = [
      ...Array.from({ length: 9 }, (_, i) => mk(i, `Safe ${i} Corp`, "AAA", 2)),
      mk(100, "Mid One Corp", "BBB", 5), mk(101, "Mid Two Corp", "BBB", 5), mk(102, "Mid Three Corp", "BBB", 5),
    ];
    const out = rankBonds(bonds, 5, 2.5, 10, 10).results.map((r) => r.isin);
    expect(out).toContain("XS0000000101");
    expect(out).not.toContain("XS0000000102");
  });
});
