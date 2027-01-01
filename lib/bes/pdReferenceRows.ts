// Pure (no database): every row loadPdReference writes to app.historical_default_probabilities. The "combined-2026-10" rows are copied
// from the code constant DEFAULT_RATES, which is what the site maths read (KPI lineage C8): the table is a copy, not a source.
import { DEFAULT_RATES, DEFAULT_YEARS } from "../seo/defaultRates";
import { SOVEREIGN_RATES, SOVEREIGN_YEARS } from "../sovereign";
import { SP_CORPORATE, SP_CORPORATE_SOURCE, SP_CORPORATE_VERSION, SP_CORPORATE_YEARS } from "./spReference";

export function pdReferenceRows(): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  const src = SP_CORPORATE_SOURCE;
  for (const [cat, pct] of SP_CORPORATE) SP_CORPORATE_YEARS.forEach((h, i) => rows.push({ data_version: SP_CORPORATE_VERSION, source_agency: src.agency, report_title: src.report, published: src.published, observation_period: src.period, issuer_category: "corporate", currency_obligation: null, rating_category: cat, horizon_years: h, cumulative_pd: pct[i] / 100, table_id: "Table 24", source_url: src.url, validation_status: "verified against source PDF 28/10/2026 (1/5/10-year anchors match the brief)", usage_rights: src.usageRights }));
  for (const [cat, pct] of SOVEREIGN_RATES) SOVEREIGN_YEARS.forEach((h, i) => rows.push({ data_version: "sp-sov-fc-2025-t16", source_agency: "S&P Global Ratings", report_title: "2025 Annual Global Sovereign Default and Rating Transition Study", published: "2026-03-04", observation_period: "1975-2025", issuer_category: "sovereign", currency_obligation: "foreign-currency", rating_category: cat, horizon_years: h, cumulative_pd: pct[i] / 100, table_id: "Table 16", source_url: "https://www.spglobal.com/ratings/en/regulatory/article/-/view/sourceId/101672087", validation_status: "supplied by the owner 27/10/2026, not re-verified against the PDF (source blocked from the sandbox)", usage_rights: "unresolved - internal use only" }));
  for (const [cat, , pct] of DEFAULT_RATES) DEFAULT_YEARS.forEach((h, i) => rows.push({ data_version: "combined-2026-10", source_agency: "10BONDS combined from public historical default studies", report_title: "lib/seo/defaultRates.ts", published: null, observation_period: "see docs/handover/default-rates.md", issuer_category: "corporate", currency_obligation: null, rating_category: cat, horizon_years: h, cumulative_pd: pct[i] / 100, table_id: null, source_url: null, validation_status: "in production use (this is the table BES uses)", usage_rights: "own derived table, customer wording: based on public historical default studies" }));
  return rows;
}
