import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pdReferenceRows } from "./bes/pdReferenceRows";
import { DEFAULT_RATES, DEFAULT_YEARS } from "./seo/defaultRates";
import { FIXTURE_BONDS, kpiSnapshot } from "./kpiLineage.fixture";
import { KPI_GLOSSARY } from "./kpiGlossary";
import { glossaryMarkdown } from "./kpiGlossaryDoc";
import { RISK_LEVELS } from "./limits";
import { UNRATED_NOTCH } from "./ranking";
import { bondNotch, bondRisk, hasRealRating, maxNotchOfRisk, riskOfLr, riskOfNotch } from "./ratings";
import { MAX_NOTCH_BY_RISK, NOTCH_OF_LR_RISK, RISK_BY_NOTCH } from "./riskTable";
import { STALE_DAYS } from "./staleRule";
import { pdOf } from "./tiers";
import before from "./kpiLineage.before.json";

describe("number-neutral: KPI snapshot over a fixed fixture equals the one taken on main 16c41f8 (before this change)", () => {
  it("every KPI function returns exactly the same values", () => {
    expect(JSON.parse(JSON.stringify(kpiSnapshot()))).toEqual(before);
  });
});

describe("C9: one source for the risk score mapping", () => {
  it("the three views equal the hand-kept arrays they replaced", () => {
    expect([...MAX_NOTCH_BY_RISK]).toEqual([0, 3, 6, 7, 8, 9, 12, 15, 18, 20]);
    expect([...NOTCH_OF_LR_RISK]).toEqual([0, 2, 5, 7, 8, 9, 11, 14, 17, 19]);
    // lib/limits.ts keeps a literal copy (RED path, client-safe): it must equal the derived table
    expect(RISK_LEVELS.map((l) => l.maxNotch)).toEqual([...MAX_NOTCH_BY_RISK]);
  });
  it("cannot drift: every derived notch maps back to its own risk level", () => {
    for (let level = 1; level <= 10; level++) {
      expect(riskOfNotch(NOTCH_OF_LR_RISK[level - 1])).toBe(level);
      expect(riskOfNotch(MAX_NOTCH_BY_RISK[level - 1])).toBe(level);
      expect(maxNotchOfRisk(level)).toBe(MAX_NOTCH_BY_RISK[level - 1]);
      // the weakest notch of the level is the last one with that level
      expect(RISK_BY_NOTCH[MAX_NOTCH_BY_RISK[level - 1] + 1]).not.toBe(level);
      // a 10BONDS score in the level gives the level's middle notch, and that notch gives the level back
      const lr = 100 - level * 10 + 5;
      expect(riskOfLr(lr)).toBe(level);
      expect(bondRisk({ ratingResolved: null, ratingSp: null, ratingMoodys: null, ratingFitch: null, lrScore: lr })).toBe(level);
    }
  });
  it("the table is monotonic (worse notch never has a lower risk) and covers notches 0..20", () => {
    expect(RISK_BY_NOTCH).toHaveLength(21);
    for (let n = 1; n < RISK_BY_NOTCH.length; n++) expect(RISK_BY_NOTCH[n]).toBeGreaterThanOrEqual(RISK_BY_NOTCH[n - 1]);
  });
});

describe("C14: the unrated fallback cannot fire on shown bonds", () => {
  it("a bond with no real rating has no notch and is not 'real'; every real one has a notch", () => {
    for (const b of FIXTURE_BONDS) {
      const real = hasRealRating(b);
      expect(real).toBe(bondNotch(b) !== null && bondRisk(b) !== null);
      if (real) expect(bondNotch(b)).not.toBeNull();
    }
    expect(FIXTURE_BONDS.some((b) => !hasRealRating(b))).toBe(true);
    expect(UNRATED_NOTCH).toBe(10);
  });
});

describe("C8: the database copy of the default table is written from the code constant", () => {
  const combined = pdReferenceRows().filter((r) => r.data_version === "combined-2026-10");
  it("has one row per rating and horizon, with the same numbers as DEFAULT_RATES (fraction = per cent / 100)", () => {
    expect(combined).toHaveLength(DEFAULT_RATES.length * DEFAULT_YEARS.length);
    for (const [cat, , pct] of DEFAULT_RATES) {
      DEFAULT_YEARS.forEach((h, i) => {
        const row = combined.find((r) => r.rating_category === cat && r.horizon_years === h);
        expect(row, `${cat} ${h}y`).toBeDefined();
        expect(row!.cumulative_pd).toBe(pct[i] / 100);
      });
    }
  });
  it("every reference row is a probability and keys are unique", () => {
    const rows = pdReferenceRows();
    const keys = new Set(rows.map((r) => [r.data_version, r.issuer_category, r.rating_category, r.horizon_years].join("|")));
    expect(keys.size).toBe(rows.length);
    for (const r of rows) expect(r.cumulative_pd as number).toBeGreaterThanOrEqual(0), expect(r.cumulative_pd as number).toBeLessThanOrEqual(1);
  });
});

describe("C15: units are named, values unchanged", () => {
  it("pdOf is per cent (0..100) and BES cumulativePd is a fraction (0..1), both declared in code", () => {
    expect(typeof pdOf).toBe("function");
    expect(readFileSync("lib/units.ts", "utf8")).toMatch(/type Percent[\s\S]*type Fraction/);
    expect(readFileSync("lib/bes/math.ts", "utf8")).toMatch(/Fraction \| null \{/);
  });
});

describe("C6: one stale rule, wording", () => {
  it("the rule is 8 calendar days and the bond-copy comments no longer say daily", () => {
    expect(STALE_DAYS).toBe(8);
    for (const f of ["lib/types.ts", "lib/bondPrice.ts", "lib/bes/benchmarkTables.ts", "lib/sample-bonds.ts"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/once a day|daily copy/);
    }
  });
});

describe("characterisation of public-number conflicts C1, C2, C3 (pins today's values; a later owner-approved change must update the snapshot on purpose)", () => {
  const snap = kpiSnapshot();
  it("C1: site and BES annual loss differ for long, low-rated bonds (pinned in the snapshot)", () => {
    const worst = snap.c1SiteVsBesAnnualLossBp.find((x) => x.notch === 18 && x.years === 27.8)!;
    expect(worst.siteBp).not.toBeCloseTo(worst.besBp, 0);
    const short = snap.c1SiteVsBesAnnualLossBp.find((x) => x.notch === 4 && x.years === 2)!;
    expect(Math.abs(short.siteBp - short.besBp)).toBeLessThan(1);
  });
  it("C2: loss-adjusted yield at duration differs from at life for a low-rated bond", () => {
    const row = snap.c2DurationVsLife.find((x) => x.notch === 17)!;
    expect(row.atDuration).not.toBe(row.atLife);
  });
  it("C3: the spread read at duration differs from the spread at maturity", () => {
    expect(snap.c3SpreadAtDurationVsMaturity.atDuration).not.toBe(snap.c3SpreadAtDurationVsMaturity.atMaturity);
  });
});

describe("KPI glossary (docs/GLOSSARY.md)", () => {
  it("every listed function still exists and is exported from its file", () => {
    for (const e of KPI_GLOSSARY) {
      const src = readFileSync(e.file, "utf8");
      expect(src, `${e.kpi}: ${e.file} ${e.symbol}`).toMatch(new RegExp(`^export\\s+(async\\s+)?(function|const|let)\\s+${e.symbol}\\b`, "m"));
    }
    expect(new Set(KPI_GLOSSARY.map((e) => e.kpi)).size).toBe(KPI_GLOSSARY.length);
  });
  it("docs/GLOSSARY.md is up to date (line numbers ignored; regenerate with scripts/kpi-glossary.ts)", () => {
    const strip = (s: string) => s.replace(/:\d+`/g, ":N`");
    expect(strip(readFileSync("docs/GLOSSARY.md", "utf8"))).toBe(strip(glossaryMarkdown()));
  });
});
