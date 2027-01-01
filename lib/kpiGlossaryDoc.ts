// Builds docs/GLOSSARY.md text from lib/kpiGlossary.ts (pure, read-only). Paths are relative to the repository root.
import { readFileSync } from "node:fs";
import { KPI_GLOSSARY } from "./kpiGlossary";

export function lineOf(file: string, symbol: string): number | null {
  const lines = readFileSync(file, "utf8").split("\n");
  const re = new RegExp(`^export\\s+(async\\s+)?(function|const|let)\\s+${symbol}\\b`);
  const i = lines.findIndex((l) => re.test(l));
  return i < 0 ? null : i + 1;
}

export function glossaryMarkdown(): string {
  const rows = KPI_GLOSSARY.map((e) => `| ${e.kpi} | ${e.definition} | \`${e.file}:${lineOf(e.file, e.symbol) ?? "?"}\` \`${e.symbol}\` | ${e.source} | ${e.unit} |`);
  return [
    "# KPI glossary",
    "",
    "One line per KPI: definition, function, source, unit. Generated from `lib/kpiGlossary.ts` by `npx vite-node -c vitest.config.ts scripts/kpi-glossary.ts`; `lib/kpiLineage.test.ts` fails when a listed function is no longer exported. Line numbers are as of generation; the test checks the name, not the line. Background and open conflicts: `docs/kpi-lineage-01-jan-2027.md`.",
    "",
    "Units: Percent = 0 to 100 (5.0 means 5 %); Fraction = 0 to 1; bp = basis points (`lib/units.ts`).",
    "",
    "| KPI | Definition | Function | Source | Unit |",
    "|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}

