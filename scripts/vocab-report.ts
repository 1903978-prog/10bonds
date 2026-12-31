// Read-only vocabulary consistency report (31 Dec 2026): distinct values of currency, seniority, sector, country and rating in public_bonds,
// and the spellings that mean the same thing. Needs a read-only DATABASE_URL already in the environment (never ACCOUNTS_DATABASE_URL); otherwise "not run".
// Run: npx vite-node -c vitest.config.ts scripts/vocab-report.ts
import postgres from "postgres";
import { cleanPgUrl } from "../lib/pgUrl";
import { countryCode, currencyCode, gradeLabel, issuerId, sectorLabel, seniorityLabel, variantGroups } from "../lib/vocab";

async function main() {
  if (!process.env.DATABASE_URL) { console.log("vocab report: not run (no DATABASE_URL in the environment)"); return; }
  const sql = postgres(cleanPgUrl(process.env.DATABASE_URL), { ssl: "require", max: 1, prepare: false });
  try {
    const rows = await sql.begin("read only", async (tx) => tx`select issuer, currency, seniority, issuer_sector, industry, country, issuer_country, rating_sp, rating_resolved from public_bonds`);
    const col = (c: string) => rows.map((r) => (r[c] == null ? null : String(r[c])));
    const count = (vals: (string | null)[]) => { const m = new Map<string, number>(); for (const v of vals) m.set(v ?? "<null>", (m.get(v ?? "<null>") ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    console.log(`bonds: ${rows.length}`);
    for (const c of ["currency", "seniority", "issuer_sector", "industry", "rating_sp", "rating_resolved", "country", "issuer_country"]) console.log(`\n${c}:`, count(col(c)).map(([v, n]) => `${v}=${n}`).join(", "));
    const unknown = (c: string, f: (v: string) => unknown) => count(col(c).filter((v): v is string => v !== null && f(v) === null)).map(([v, n]) => `${v}=${n}`).join(", ") || "none";
    console.log("\nnot recognised by lib/vocab.ts:");
    console.log("  currency:", unknown("currency", currencyCode));
    console.log("  seniority:", unknown("seniority", seniorityLabel));
    console.log("  issuer_country:", unknown("issuer_country", countryCode));
    console.log("  country:", unknown("country", countryCode));
    console.log("  rating_sp:", unknown("rating_sp", gradeLabel));
    console.log("  issuer_sector not one of the twelve (before alias):", count(col("issuer_sector").filter((v): v is string => v !== null && sectorLabel(v) === "Unclassified")).map(([v, n]) => `${v}=${n}`).join(", ") || "none");
    for (const [name, key] of [["issuer", (v: string) => issuerId(v)], ["seniority", (v: string) => seniorityLabel(v)], ["country", (v: string) => countryCode(v)]] as const) {
      const g = variantGroups(col(name === "country" ? "issuer_country" : name), key);
      console.log(`\n${name}: ${g.length} value(s) written in more than one way`);
      for (const x of g.slice(0, 30)) console.log(`  ${x.variants.join("  |  ")}  (${x.count})`);
    }
  } finally { await sql.end(); }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
