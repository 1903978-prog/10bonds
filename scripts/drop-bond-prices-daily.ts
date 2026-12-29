// Drops the empty, unused table app.bond_prices_daily (DEC-0005, docs/plan-drop-bond-prices-daily.md).
//
//   npx vite-node -c vitest.config.ts scripts/drop-bond-prices-daily.ts            read-only: rows, dependents, table count
//   npx vite-node -c vitest.config.ts scripts/drop-bond-prices-daily.ts --apply    drop it, only inside the guarded workflow on main
//
// Database: REPAIR_DATABASE_URL (a login that owns the table). --apply is a destructive production change: it needs an APPROVED CHG row,
// Livio's environment click, a fresh backup + restore test and the single-use claim (see .github/workflows/drop-bond-prices-daily.yml).
// Safety inside the script: ONE transaction; the table must have 0 rows, no view or rule on it and no foreign key in or out; the statement has
// no cascade, so anything that still depends on it makes the drop fail; after it the table is gone and exactly one table fewer exists.
import postgres from "postgres";

const url = process.env.REPAIR_DATABASE_URL;
if (!url) { console.error("REPAIR_DATABASE_URL is not set."); process.exit(2); }
const apply = process.argv.includes("--apply");
if (apply && (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REF !== "refs/heads/main" || !process.env.GITHUB_RUN_ID)) {
  console.error("BLOCKED: --apply runs only inside the guarded workflow on main (see docs/livio-asks.md, Production change approvals)");
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {}, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require" });
const TABLE = "app.bond_prices_daily";

async function state(q: typeof sql) {
  const [t] = await q`select to_regclass(${TABLE}) is not null as present`;
  if (!t.present) return { present: false, rows: 0, links: 0, views: 0, tables: 0 };
  const [r] = await q.unsafe(`select count(*)::int as n from ${TABLE}`);
  const [l] = await q`select count(*)::int as n from pg_constraint where contype = 'f' and (conrelid = ${TABLE}::regclass or confrelid = ${TABLE}::regclass)`;
  const [v] = await q`select count(*)::int as n from pg_depend d join pg_rewrite w on w.oid = d.objid where d.refobjid = ${TABLE}::regclass and d.classid = 'pg_rewrite'::regclass`;
  const [c] = await q`select count(*)::int as n from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE'`;
  return { present: true, rows: r.n as number, links: l.n as number, views: v.n as number, tables: c.n as number };
}

try {
  console.log(`Database: ${new URL(url).host} · mode: ${apply ? "APPLY (writes)" : "read-only check"} · ${new Date().toISOString()}`);
  const before = await state(sql);
  console.log("before:", JSON.stringify(before));
  const unsafe = !before.present || before.rows !== 0 || before.links !== 0 || before.views !== 0;
  if (!apply) {
    console.log(unsafe ? "NOT SAFE to drop (or already gone): see numbers above." : "Safe to drop: empty, no foreign keys, no views.");
    process.exit(unsafe ? 1 : 0);
  }
  if (unsafe) { console.error("BLOCKED: table is missing, not empty, or something depends on it. Nothing changed."); process.exit(1); }
  await sql.begin(async (tx) => {
    await tx.unsafe(`lock table ${TABLE} in access exclusive mode nowait`);
    const inTx = await state(tx as unknown as typeof sql);
    if (inTx.rows !== 0 || inTx.links !== 0 || inTx.views !== 0) throw new Error("table changed since the check; rolled back");
    await tx.unsafe(`drop table ${TABLE}`); // no cascade on purpose
    const after = await state(tx as unknown as typeof sql);
    if (after.present || after.tables !== before.tables - 1) throw new Error(`unexpected result ${JSON.stringify(after)}; rolled back`);
  });
  const done = await state(sql);
  console.log("after:", JSON.stringify(done));
  if (done.present) { console.error("FAILED: table still present"); process.exit(1); }
  console.log("OK: app.bond_prices_daily dropped.");
} catch (e) {
  console.error("FAILED:", (e as Error).message);
  process.exit(1);
} finally {
  await sql.end({ timeout: 5 });
}
