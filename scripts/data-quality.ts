// Read-only data-quality report (W23, 01 Jan 2027; fixes 14 and 15 of docs/kpi-lineage-01-jan-2027.md). Prints counts and the 10 worst examples per check.
// Needs a READ-ONLY DATABASE_URL in the environment; without one it prints "live check: not run" and exits 0. Never asks for a secret, never writes:
// every statement runs in a read-only transaction. Run: npx vite-node -c vitest.config.ts scripts/data-quality.ts
import postgres from "postgres";
import { checkDates, checkDuplicates, checkImplausible, checkOrphans, checkSpread, checkYieldVsPrice, consistencyScore, type Finding, type QRow } from "../lib/dataQuality";

const url = process.env.DATABASE_URL;
if (!url) { console.log("live check: not run (no DATABASE_URL in the environment)"); process.exit(0); }
const sql = postgres(url, { max: 1, idle_timeout: 5, connection: { options: "-c default_transaction_read_only=on" } });
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const show = (title: string, f: Finding[]) => { console.log(`  ${title}`); for (const x of f) console.log(`    ${x.isin}  ${x.detail}`); };
const rate = (n: number, d: number) => (d > 0 ? n / d : 0);

const bonds = await sql`select isin, issuer, currency, coupon, maturity, gross_ytm, modified_duration, spread_bund_bp, ytm_as_of, price_as_of, clean_price, coupon_frequency, inflation_linked from public_bonds`;
const rows: QRow[] = bonds.map((r) => ({ isin: r.isin, issuer: r.issuer, currency: r.currency, coupon: num(r.coupon), maturity: r.maturity ? new Date(r.maturity).toISOString().slice(0, 10) : null, gross_ytm: num(r.gross_ytm), modified_duration: num(r.modified_duration), spread_bund_bp: num(r.spread_bund_bp), ytm_as_of: iso(r.ytm_as_of), price_as_of: iso(r.price_as_of), clean_price: num(r.clean_price), coupon_frequency: num(r.coupon_frequency), inflation_linked: r.inflation_linked }));
console.log(`bond copy rows: ${rows.length}`);

const y = checkYieldVsPrice(rows);
console.log(`\n(a) stored yield vs yield from price (tolerance 15 bp): checked ${y.checked}, flagged ${y.flagged}, of which explained by a semi-annual reading ${y.explainedBySemiAnnual}; not checkable ${JSON.stringify(y.skipped)}`);
console.log(`  by settle date: ${JSON.stringify(y.byDateBasis)} (yield_date = the price has no date of its own, so the yield date is used)`);
console.log(`  per currency: ${Object.entries(y.byCurrency ?? {}).sort((a, b) => b[1].checked - a[1].checked).slice(0, 8).map(([c, v]) => `${c} ${v.flagged}/${v.checked}`).join(", ")}`);
show("worst 10:", y.worst);

let spreadRate: number | null = null;
try {
  const [d] = await sql`select observation_date d from app.benchmark_curve where benchmark = 'DE_BUND' and curve_type = 'ZAR' group by 1 having count(*) = 30 order by 1 desc limit 1`;
  const pts = (await sql`select maturity_years, yield_percent from app.benchmark_curve where benchmark = 'DE_BUND' and curve_type = 'ZAR' and observation_date = ${d.d} order by maturity_years`).map((r) => ({ years: Number(r.maturity_years), ytm: Number(r.yield_percent) }));
  const eur = rows.filter((r) => r.currency === "EUR");
  const s = checkSpread(eur, pts);
  spreadRate = rate(s.flagged, s.checked);
  console.log(`\n(b) stored spread_bund_bp vs app spread (official Bund curve ${new Date(d.d).toISOString().slice(0, 10)}, EUR, tolerance 25 bp): checked ${s.checked}, flagged ${s.flagged}; skipped ${JSON.stringify(s.skipped)}`);
  show("worst 10:", s.worst);
} catch (e) { console.log(`\n(b) spread check: not run (${(e as Error).message.slice(0, 80)})`); }

const dt = checkDates(rows);
console.log(`\n(c) yield date vs price date: rows with price and date ${dt.checked}; yield date more than 3 days older than the price date ${dt.yieldDateOlderThanPrice}; of those the yield already matches the newest price (stale date, fresh value) ${dt.flagged}; yield date missing ${dt.yieldDateMissing}`);
show("worst 10 (days):", dt.worst);

let orphanRate: number | null = null;
try {
  const codes = new Set((await sql`select isin from app.bond_codes`).map((r) => r.isin as string));
  const tables: Record<string, { isin: string; n: number }[]> = {};
  for (const t of ["bond_price_weeks", "risk_calc_results", "ytm_history", "assessment_evidence", "credit_research_runs", "bond_daily_prices"]) {
    tables[t] = (await sql.unsafe(`select isin, count(*)::int n from app.${t} group by isin`)).map((r) => ({ isin: r.isin as string, n: Number(r.n) }));
  }
  const o = checkOrphans(tables, codes);
  let tot = 0, orph = 0;
  console.log(`\n(d) ISINs without a bond code (bond_codes has ${codes.size}):`);
  for (const [t, v] of Object.entries(o)) { tot += v.rows; orph += v.orphanRows; console.log(`  ${t}: ${v.orphanIsins} ISINs, ${v.orphanRows} of ${v.rows} rows${v.examples.length ? `; e.g. ${v.examples.slice(0, 10).join(", ")}` : ""}`); }
  const copy = new Set(rows.map((r) => r.isin));
  const missing = [...copy].filter((i) => !codes.has(i));
  console.log(`  bond copy ISINs with no bond code: ${missing.length}${missing.length ? `; e.g. ${missing.slice(0, 10).join(", ")}` : ""}`);
  orphanRate = rate(orph, tot);
} catch (e) { console.log(`\n(d) orphan check: not run (${(e as Error).message.slice(0, 80)})`); }

const du = checkDuplicates(rows);
console.log(`\n(e) duplicates: duplicate ISINs ${du.duplicateIsins}; same terms under two ISINs ${du.sameTermsUnderTwoIsins}; issuer spelling variants ${du.spellingVariantGroups} groups; near-duplicate issuers ${du.nearDuplicateIssuerGroups} groups`);
show("duplicate ISINs:", du.worst.duplicateIsins); show("same terms, two ISINs:", du.worst.sameTerms);
for (const g of du.worst.spelling) console.log(`    spelling: ${g.variants.join(" | ")} (${g.count} bonds)`);
for (const g of du.worst.near) console.log(`    near: ${g.issuers.join(" | ")}`);

const im = checkImplausible(rows);
console.log(`\n(f) null or implausible values: rows flagged ${im.flagged} of ${im.rows}; per rule ${JSON.stringify(im.perRule)}`);
for (const [k, f] of Object.entries(im.worst)) if (f.length) show(`${k}, worst 10:`, f);

const sc = consistencyScore({ yieldRate: rate(y.flagged, y.checked), spreadRate, dateRate: rate(dt.flagged, dt.checked), orphanRate, duplicateRate: rate(du.duplicateIsins + du.sameTermsUnderTwoIsins, rows.length), implausibleRate: rate(im.flagged, im.rows) });
console.log(`\ndata consistency score: ${sc.score} / 10${sc.capped ? " (capped at 7: a check was not run)" : ""}`);
await sql.end();
