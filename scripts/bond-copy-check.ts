// Read-only data quality report on public.public_bonds. Prints counts only (no bond details).
// Needs a READ-ONLY DATABASE_URL in the environment; without one it prints "not run" and exits 0.
// Run: npx vite-node -c vitest.config.ts scripts/bond-copy-check.ts
import postgres from "postgres";
import { ISSUE_TEXT, summarise, type CopyRow } from "../lib/bondCopyChecks";

const url = process.env.DATABASE_URL;
if (!url) { console.log("bond copy check: not run (no DATABASE_URL in the environment)"); process.exit(0); }
const sql = postgres(url, { max: 1, idle_timeout: 5, connection: { options: "-c default_transaction_read_only=on" } });
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const rows = await sql`select isin, currency, gross_ytm, modified_duration, clean_price, price_as_of, ytm_as_of, price_source, maturity from public_bonds`;
const mapped: CopyRow[] = rows.map((r) => ({
  isin: r.isin, currency: r.currency, gross_ytm: num(r.gross_ytm), modified_duration: num(r.modified_duration), clean_price: num(r.clean_price),
  price_as_of: iso(r.price_as_of), ytm_as_of: iso(r.ytm_as_of), price_source: r.price_source, maturity: iso(r.maturity),
}));
const s = summarise(mapped);
console.log(`rows ${s.rows}, duplicate ISINs ${s.duplicateIsins}`);
for (const [k, n] of Object.entries(s.perIssue).sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)}  ${ISSUE_TEXT[k as keyof typeof ISSUE_TEXT]}`);
await sql.end();
