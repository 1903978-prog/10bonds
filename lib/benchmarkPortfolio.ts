import { DEFAULT_FILTER } from "./bondFilter";
import { loadBondsFor } from "./bonds";
import { TERMS } from "./limits";
import type { SliderPosition } from "./sliderPortfolios";
import { activeSnapshot, holdingsOf } from "./sliderSnapshot";
import { bondRisk } from "./ratings";
import { cleanIssuer } from "./issuer";

// The 10bonds side of the home page benchmark card (the owner, 24/10/2026): one slider list, medium term, worked out live
// under the current rules (rated bonds only, worst-of-three risk), so its figures follow the data. Null until ready.
// `bonds`: the same list's 10 bonds, shown by name on the landing carousel (the owner, 24/10/2026), highest return first.
export type BenchmarkBond = { name: string; year: number | null; risk: number | null; ytm: number | null };
export type BenchmarkPortfolio = { ytm: number; avgRisk: number; duration: number | null; asOf: string | null; bonds: BenchmarkBond[]; position?: number; term?: string };

async function describe(p: SliderPosition): Promise<BenchmarkPortfolio | null> {
  if (p.unavailable || p.ytm == null || p.avgRisk == null) return null;
  const src = await loadBondsFor(DEFAULT_FILTER);
  const by = new Map(src.bonds.map((b) => [b.isin, b]));
  const ds = p.isins.map((i) => by.get(i)?.modifiedDuration).filter((d): d is number => d != null);
  const bonds = p.isins.map((i) => by.get(i)).filter((b) => b !== undefined).map((b) => ({
    name: cleanIssuer(b.issuer) ?? b.name,
    year: b.maturity ? Number(b.maturity.slice(0, 4)) : null,
    risk: bondRisk(b),
    ytm: b.grossYtm,
  })).sort((a, b) => (b.ytm ?? 0) - (a.ytm ?? 0));
  const duration = ds.length ? Math.round((ds.reduce((a, b) => a + b, 0) / ds.length) * 10) / 10 : null;
  return { ytm: p.ytm, avgRisk: p.avgRisk, duration, asOf: src.asOf ?? null, bonds, position: p.position };
}

// The published efficient-portfolio snapshot's lists for one term, with their ISINs (10 Dec 2026). Read-only: the home page
// card never starts a solver build (the live slider path built all three terms on every visit and answered null meanwhile).
let held: { id: number; h: Map<string, string[]> } | null = null;
const HZ = { short: "SHORT", mid: "MEDIUM", long: "LONG" } as const;
async function termPositions(term: (typeof TERMS)[number]["key"]): Promise<SliderPosition[] | null> {
  const snap = await activeSnapshot(DEFAULT_FILTER);
  if (!snap) return null;
  if (held?.id !== snap.id) held = { id: snap.id, h: await holdingsOf(snap.id) };
  const h = held.h;
  return snap.horizons[term].map((p) => ({ ...p, isins: h.get(`${HZ[term]}:${p.position}`) ?? [] }));
}

export async function benchmarkPortfolio(position: number): Promise<BenchmarkPortfolio | null> {
  const positions = await termPositions(TERMS[1].key);
  if (!positions) return null;
  // Fewer positions when the frontier has fewer distinct lists: the nearest one.
  let p = positions[Math.min(position, positions.length) - 1];
  if (p?.sameAs) p = positions[p.sameAs - 1];
  return p ? describe(p) : null;
}

/** Candidates within this many risk levels of the best risk match are compared on duration (owner, 28/10/2026). */
const RISK_SLACK = 0.2;

/**
 * The stored list that matches the ETF benchmark: closest average risk first (any of the three terms), then the closest
 * duration, never a list of a different risk level just because it has the right duration (the owner, 28/10/2026).
 */
export async function benchmarkMatch(etf: { risk: number; duration: number }): Promise<BenchmarkPortfolio | null> {
  const cands: { p: SliderPosition; term: string; gap: number }[] = [];
  for (const t of TERMS) {
    for (const p of (await termPositions(t.key)) ?? []) if (!p.unavailable && !p.sameAs && p.ytm != null && p.avgRisk != null) cands.push({ p, term: t.key, gap: Math.abs(p.avgRisk - etf.risk) });
  }
  if (!cands.length) return null;
  const best = Math.min(...cands.map((c) => c.gap));
  let out: BenchmarkPortfolio | null = null;
  let outGap = Infinity;
  for (const c of cands.filter((c) => c.gap <= best + RISK_SLACK)) {
    const d = await describe(c.p);
    if (!d || d.duration == null || !d.bonds.length) continue;
    // A list whose bonds all still trade beats one that lost some since the weekly snapshot when their durations are within a year (11 Dec 2026: the closest
    // match had 8 of its 10 bonds left, so the home page kept its old stored list).
    const dg = Math.abs(d.duration - etf.duration) + (d.bonds.length < c.p.isins.length ? 1 : 0);
    if (dg < outGap) { out = { ...d, term: c.term }; outGap = dg; }
  }
  return out;
}
