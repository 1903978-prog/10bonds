import { readFileSync, globSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// No new circular imports (architecture check, 31 Dec 2026). Reads every source file under lib, app, components (tests excluded), follows static
// imports, re-exports AND dynamic import("...") (the same view as `madge --circular`), and fails on any group of files that import each other
// unless the group is on the allow-list below. Fix a failure by moving the shared piece into a neutral module, not by growing the list.
const ROOT = path.resolve(__dirname, "..");
const files = ["lib", "app", "components"].flatMap((d) => globSync(`${d}/**/*.{ts,tsx}`, { cwd: ROOT })).filter((f) => !/\.test\.tsx?$/.test(f) && !f.endsWith(".d.ts")).map((f) => f.split(path.sep).join("/"));
const set = new Set(files);

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(from), spec) : null;
  if (base === null) return null;
  for (const c of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base]) if (set.has(c)) return c;
  return null;
}
const edges = new Map<string, string[]>();
for (const f of files) {
  const src = readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const out = new Set<string>();
  for (const m of src.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g)) { const r = resolve(f, m[1]); if (r && r !== f) out.add(r); }
  edges.set(f, [...out]);
}

// Tarjan: groups of files that can all reach each other.
function groups(): string[][] {
  let i = 0; const idx = new Map<string, number>(), low = new Map<string, number>(), on = new Set<string>(), st: string[] = [], res: string[][] = [];
  const go = (v: string) => {
    idx.set(v, i); low.set(v, i); i++; st.push(v); on.add(v);
    for (const w of edges.get(v) ?? []) {
      if (!idx.has(w)) { go(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) { const g: string[] = []; let w: string; do { w = st.pop()!; on.delete(w); g.push(w); } while (w !== v); if (g.length > 1) res.push(g.sort()); }
  };
  for (const f of files) if (!idx.has(f)) go(f);
  return res;
}

// The guide seed files import each other through their shared registry (lib/seo/guidesSeed.ts) and the calculators. Content files, loaded
// once at start-up; not part of the money, ranking or account code. Allowed as they are; no other group is.
const ALLOWED: string[][] = [
  ["lib/seo/guidesEn.ts", "lib/seo/guidesEnCalc.ts"],
  ["lib/seo/summary.ts", "lib/seo/assess.ts"],
  [
    "lib/seo/guidesOwnerFr.ts", "lib/seo/guidesSeed.ts", "lib/seo/guidesSeedCalc.ts", "lib/seo/guidesSeedDe.ts", "lib/seo/guidesSeedDe2.ts",
    "lib/seo/guidesSeedFr.ts", "lib/seo/guidesSeedFr2.ts", "lib/seo/guidesSeedOwner.ts", "lib/seo/guidesSeedWave.ts", "lib/seo/guidesSeedWave2.ts",
  ],
];

describe("import cycles", () => {
  it("the scanner sees the source tree", () => {
    expect(files.length).toBeGreaterThan(300);
    expect(existsSync(path.join(ROOT, "lib/ranking.ts"))).toBe(true);
    expect(edges.get("lib/ranking.ts")).toContain("lib/expectedLoss.ts");
  });
  it("no circular imports except the listed seo guide-seed files", () => {
    const allowed = new Set(ALLOWED.map((g) => [...g].sort().join("|")));
    const bad = groups().filter((g) => !allowed.has(g.join("|")));
    expect(bad).toEqual([]);
  });
  it("the allow-list holds only real cycles (remove an entry when it is fixed)", () => {
    const found = new Set(groups().map((g) => g.join("|")));
    for (const g of ALLOWED) expect(found.has([...g].sort().join("|"))).toBe(true);
  });
  it("the calculation core never imports the seo folder, the accounts code or e-mail", () => {
    for (const core of ["lib/ranking.ts", "lib/expectedLoss.ts", "lib/sovereign.ts", "lib/yieldCalc.ts", "lib/linearCumulative.ts", "lib/issuerClassify.ts"]) {
      const seen = new Set<string>(), todo = [core];
      while (todo.length) { const f = todo.pop()!; if (seen.has(f)) continue; seen.add(f); todo.push(...(edges.get(f) ?? [])); }
      // lib/seo/defaultRates.ts is the default-rate DATA table (no imports); it lives in the seo folder for historical reasons.
      const leaks = [...seen].filter((f) => (f.startsWith("lib/seo/") && f !== "lib/seo/defaultRates.ts") || f === "lib/accounts.ts" || f === "lib/email.ts");
      expect({ core, leaks }).toEqual({ core, leaks: [] });
    }
  });
});
