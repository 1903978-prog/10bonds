import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { SAMPLE_BONDS } from "./sample-bonds";
import { rankBonds, ytmCapsByRisk } from "./ranking";
import { bondNotch } from "./ratings";
import { DURATION_STEPS, LIMITS } from "./limits";

// 31 Dec 2026 (speed work): the ranking's swap search was rewritten to read number arrays. This pins the lists to what the code produced before.
// EXPECTED was taken from the unchanged code on the same seeded data; a different list for any target, duration or risk changes the hash.
function synthetic(count: number) {
  let seed = 11;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const base = SAMPLE_BONDS.filter((b) => bondNotch(b) !== null);
  return Array.from({ length: count }, (_, i) => {
    const b = base[i % base.length];
    return { ...b, isin: "XS" + String(i).padStart(10, "0"), issuer: `${b.issuer} Group ${Math.floor(rnd() * 120)} S.A.`, grossYtm: Math.max(0.5, (b.grossYtm ?? 3) + (rnd() - 0.5) * 3), modifiedDuration: Math.max(0.2, (b.modifiedDuration ?? 5) * (0.3 + rnd() * 2.2)) };
  });
}

describe("ranking lists are unchanged by the speed work", () => {
  it("gives the same caps and the same lists as before", () => {
    const bonds = synthetic(900);
    const durations = DURATION_STEPS.filter((_, i) => i % 6 === 0);
    const caps = ytmCapsByRisk(bonds, durations, LIMITS.ytm);
    const lists: string[][] = [];
    for (const risk of [3, 6, 10]) for (const d of durations) {
      const cap = caps[String(risk)][String(d)];
      if (cap == null) continue;
      for (const t of [cap, cap - 0.3, cap - 0.8]) if (t >= LIMITS.ytm.min) lists.push(rankBonds(bonds, d, Math.round(t * 100) / 100, undefined, risk).results.map((r) => r.isin));
    }
    expect(lists.length).toBeGreaterThan(20);
    expect(createHash("sha1").update(JSON.stringify([caps, lists])).digest("hex")).toBe("324e0a1187b2eacc76abcb32506115744bb746d1");
  });
});
