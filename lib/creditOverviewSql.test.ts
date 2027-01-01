import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Admin credit overview (01 Jan 2027, docs/db-performance-01-jan-2027.md): the 40 newest jobs are cut in a subquery BEFORE the join to
// app.bond_credit_analysis. Joined first, Postgres read the big `detail` JSON of every row (~176,000 buffers, 735 ms); cut first it reads 40 (~1,000 buffers, 7 ms).
describe("lib/creditResearchDb.ts overview query", () => {
  const src = readFileSync(new URL("./creditResearchDb.ts", import.meta.url), "utf8");
  it("limits the jobs in a subquery before joining the analysis table", () => {
    expect(src).toMatch(/from \(select [^)]*from app\.credit_research_jobs order by updated_at desc limit 40\) j\s+left join app\.bond_credit_analysis a on a\.isin = j\.isin/);
  });
  it("no longer joins the whole jobs table to the analysis table and limits afterwards", () => {
    expect(src).not.toMatch(/from app\.credit_research_jobs j left join app\.bond_credit_analysis a on a\.isin = j\.isin order by j\.updated_at desc limit 40/);
  });
});
