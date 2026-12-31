import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allowlistFingerprint, findCreatedTables, findUnreadableCreates, findTableUsers, namingBreak, parseDecisions, readSchema, ROOT, unlinkedReferenceColumns } from "./schemaParse";
import { AREAS, REGISTER } from "./schemaRegister";
import { FK_ALLOWLIST_BASELINE, UNAPPROVED_LEGACY_TABLES } from "./schemaBaseline";
import { renderSchemaMap } from "./schemaMap";

// The automatic block of SCHEMA-CHECKLIST / TABLE-GATE (CLAUDE.md). Needs no database: the schema is read from docs/database-schema.txt, which
// lib/schema.db.test.ts proves equals what the app builds. Runs in the normal `npm test`, so it blocks a merge in CI.

/**
 * Reference columns that existed on 04 Dec 2026 and have no database link. Listed by "table.column". This list can only SHRINK:
 *  - removing an entry (because the link was added) needs a new decision in docs/decisions.md with the new count and hash;
 *  - adding an entry fails unless a decision in docs/decisions.md with "Allowlist growth approved by: Livio ..." records the new count and hash.
 * Why they have no link (docs/fk-register.md, lib/dbLinks.ts): ISINs and batch ids point into the bond copy (another login), and the other
 * columns are names, e-mail addresses or external (Stripe) ids kept as written.
 */
const FK_ALLOWLIST: string[] = [
  "assessment_evidence.isin",
  "benchmark_curve.series_id",
  "bes_bonds.isin",
  "bes_runs.batch_id", "bes_runs.requested_by",
  "best_bonds.isin",
  "bond_codes.bond_code",
  "bond_credit_analysis.human_validated_by",
  "bond_daily_prices.isin",
  "bond_import_rows.isin",
  "bond_price_weeks.isin",
  "bond_runs.isin",
  "broker_tariffs.created_by", "broker_tariffs.approved_by",
  "consents.visitor_id",
  "correction_requests.isin",
  "credit_research_runs.isin",
  "discount_codes.stripe_coupon_id", "discount_codes.stripe_promo_id",
  "efficient_portfolio_holdings.portfolio_id", "efficient_portfolio_holdings.isin",
  "efficient_portfolio_jobs.batch_id",
  "efficient_portfolio_positions.portfolio_id",
  "efficient_portfolio_snapshots.batch_id",
  "historical_default_probabilities.table_id",
  "llm_calls.isin",
  "outreach.batch",
  "pe_positions.bond_codes",
  "pe_reference_samples.batch_id",
  "pe_runs.batch_id",
  "refresh_requests.requested_by",
  "risk_calc_results.isin",
  "risk_premium_audit.by_email", "risk_premium_audit.version_id",
  "risk_premium_versions.created_by", "risk_premium_versions.activated_by",
  "risk_spread_reviews.isin", "risk_spread_reviews.by_email",
  "seo_assessments.by_email",
  "seo_guide_log.by_email",
  "seo_manual.by_email",
  "users.stripe_customer_id", "users.stripe_subscription_id",
  "ytm_history.isin",
];

const schema = readSchema();
const decisions = parseDecisions(readFileSync(path.join(ROOT, "docs", "decisions.md"), "utf8"));
const tableNames = schema.tables.map((t) => t.name);

describe("table register", () => {
  it("every table in the schema has a register entry, and every entry is a real table (or planned)", () => {
    expect(tableNames.filter((t) => !REGISTER[t])).toEqual([]);
    expect(Object.keys(REGISTER).filter((t) => !tableNames.includes(t) && !REGISTER[t].plannedUse)).toEqual([]);
  });

  it("every entry is complete: one-sentence purpose, a known area, related tables that exist", () => {
    const bad: string[] = [];
    for (const [name, e] of Object.entries(REGISTER)) {
      if (!/^[A-Z].*\.$/.test(e.purpose) || e.purpose.length > 200) bad.push(`${name}: purpose must be one sentence ending with a full stop (max 200 characters)`);
      if (!AREAS.includes(e.area)) bad.push(`${name}: unknown area`);
      for (const r of e.related) if (!REGISTER[r]) bad.push(`${name}: related table ${r} is not in the register`);
    }
    expect(bad).toEqual([]);
  });

  it("an approval named in the register exists in docs/decisions.md and names Livio", () => {
    const ok = new Set(decisions.filter((d) => d.approvedBy).map((d) => d.id));
    expect(Object.entries(REGISTER).filter(([, e]) => e.approval && !ok.has(e.approval)).map(([n, e]) => `${n}: ${e.approval}`)).toEqual([]);
  });

  it("a table without a recorded approval is one of the old ones (TABLE-GATE)", () => {
    expect(Object.entries(REGISTER).filter(([n, e]) => !e.approval && !UNAPPROVED_LEGACY_TABLES.includes(n)).map(([n]) => n)).toEqual([]);
  });

  it("the list of old tables accepted by DEC-0007 is exactly the 82 of 31 Dec 2026 (a NEW table needs the owner's yes/no first, TABLE-GATE)", () => {
    const sorted = [...UNAPPROVED_LEGACY_TABLES].sort();
    const sha256 = createHash("sha256").update(sorted.join("\n")).digest("hex");
    expect({ count: sorted.length, sha256 }, "UNAPPROVED_LEGACY_TABLES may only shrink. A new table must NOT be added to it: it needs the owner's yes/no first (TABLE-GATE) and its own decision in docs/decisions.md.")
      .toEqual({ count: 82, sha256: "8fcecd34141fac053f33f565e0163a47093a22cf1b24835b2d02079cc43c9b6f" });
  });

  it("every table has code that reads or writes it, or a planned use recorded in the register", () => {
    const users = findTableUsers(tableNames);
    expect(tableNames.filter((t) => !users[t]?.length && !REGISTER[t]?.plannedUse)).toEqual([]);
  });

  it("naming patterns hold for new tables (isNew); existing tables are never renamed", () => {
    expect(Object.entries(REGISTER).filter(([, e]) => e.isNew).map(([n, e]) => [n, namingBreak(n, e.kind)]).filter(([, b]) => b)).toEqual([]);
  });
});

describe("migrations", () => {
  it("every table that code creates is in the register", () => {
    const created = [...new Set(findCreatedTables().map((c) => c.table))];
    expect(created.filter((t) => !REGISTER[t])).toEqual([]);
  });

  it("every table that code creates is in docs/database-schema.txt (so the schema file and the map cannot miss one)", () => {
    const created = [...new Set(findCreatedTables().map((c) => c.table))];
    expect(created.filter((t) => !tableNames.includes(t))).toEqual([]);
  });
});

describe("unusual create-table statements", () => {
  it("no code creates a table in a way the guard cannot read (unlogged, quoted name, ${name}, as select, like)", () => {
    expect(findUnreadableCreates()).toEqual([]);
  });
});

describe("schema map", () => {
  it("docs/schema-map.md is up to date (run: npx vite-node -c vitest.config.ts scripts/schema-map.ts)", () => {
    expect(readFileSync(path.join(ROOT, "docs", "schema-map.md"), "utf8")).toBe(renderSchemaMap(schema));
  });
});

describe("database links", () => {
  const unlinked = unlinkedReferenceColumns(schema).map((u) => `${u.table}.${u.column}`);

  it("a column that refers to another table or list has a database link, unless it is on the allowlist", () => {
    expect(unlinked.filter((u) => !FK_ALLOWLIST.includes(u))).toEqual([]);
  });

  it("the allowlist holds no stale entry (a column that was dropped or now has a link must be removed from it)", () => {
    expect(FK_ALLOWLIST.filter((u) => !unlinked.includes(u))).toEqual([]);
  });

  it("the allowlist only shrinks: nothing outside the frozen baseline", () => {
    expect(FK_ALLOWLIST.filter((u) => !FK_ALLOWLIST_BASELINE.includes(u))).toEqual([]);
  });

  it("the allowlist has no duplicates", () => {
    expect(new Set(FK_ALLOWLIST).size).toBe(FK_ALLOWLIST.length);
  });

  it("the allowlist matches the newest owner-approved decision (count and hash), and no decision grows it without the owner's approval", () => {
    const entries = decisions.filter((d) => d.allowlistCount !== null);
    expect(entries.length).toBeGreaterThan(0);
    for (const d of entries) expect(d.approvedBy, `${d.id} must name Livio`).toBeTruthy();
    for (let i = 1; i < entries.length; i++) {
      if (entries[i].allowlistCount! > entries[i - 1].allowlistCount!) expect(entries[i].allowlistGrowthApprovedBy, `${entries[i].id} grows the allowlist`).toBeTruthy();
    }
    const newest = entries[entries.length - 1];
    const now = allowlistFingerprint(FK_ALLOWLIST);
    expect({ count: now.count, sha256: now.sha256 }, `allowlist differs from ${newest.id}: record a new owner-approved decision with this count and hash`)
      .toEqual({ count: newest.allowlistCount, sha256: newest.allowlistSha256 });
  });
});

describe("decision log", () => {
  it("SCHEMA-CHECKLIST, TABLE-GATE and SCHEMA-REVIEW are recorded as owner-approved rules", () => {
    for (const rule of ["SCHEMA-CHECKLIST", "TABLE-GATE", "SCHEMA-REVIEW"]) {
      expect(decisions.some((d) => d.kind === "rule" && d.title.includes(rule) && d.approvedBy), rule).toBe(true);
    }
  });
  it("decision ids are unique and in order", () => {
    const ids = decisions.map((d) => d.id);
    expect(ids).toEqual([...new Set(ids)].sort());
  });
});
