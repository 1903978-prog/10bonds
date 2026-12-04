// Whole-schema review (SCHEMA-REVIEW in CLAUDE.md). Prints findings only; changes nothing, anywhere.
// Usage: npx vite-node -c vitest.config.ts scripts/schema-review.ts
// The live comparison runs only when a READ-ONLY DATABASE_URL is already in the environment; it opens a read-only transaction and never
// uses the read/write ACCOUNTS_DATABASE_URL. Without it, the live parts print "live check: not run".
import { findTableUsers, namingBreak, readDecisions, readSchema, unlinkedReferenceColumns } from "@/lib/schemaParse";
import { REGISTER } from "@/lib/schemaRegister";

type Counts = Record<string, number>;

async function liveCheck(schema: ReturnType<typeof readSchema>): Promise<{ empty: string[]; onlyLive: string[]; onlyDoc: string[]; colDiff: string[]; counts: Counts } | string> {
  const url = process.env.DATABASE_URL;
  if (!url) return "not run (no read-only DATABASE_URL in the environment)";
  try {
    const { default: postgres } = await import("postgres");
    const { cleanPgUrl } = await import("@/lib/pgUrl");
    const sql = postgres(cleanPgUrl(url), { max: 1, connect_timeout: 15, onnotice: () => {} });
    try {
      return await sql.begin("read only", async (tx) => {
        const cols = await tx`select table_name t, column_name c from information_schema.columns where table_schema = 'app'`;
        const live = new Map<string, Set<string>>();
        for (const r of cols) { const t = String(r.t); if (!live.has(t)) live.set(t, new Set()); live.get(t)!.add(String(r.c)); }
        if (!live.size) throw new Error("this login cannot see schema app");
        const doc = new Map(schema.tables.map((t) => [t.name, new Set(t.columns.map((c) => c.name))]));
        const counts: Counts = {};
        const empty: string[] = [];
        for (const t of live.keys()) {
          const [row] = await tx.unsafe(`select count(*)::int n from (select 1 from app."${t.replace(/"/g, "")}" limit 1) x`);
          counts[t] = Number(row.n);
          if (!row.n) empty.push(t);
        }
        const colDiff: string[] = [];
        for (const [t, dc] of doc) {
          const lc = live.get(t);
          if (!lc) continue;
          for (const c of dc) if (!lc.has(c)) colDiff.push(`${t}.${c} is documented but not in the live database`);
          for (const c of lc) if (!dc.has(c)) colDiff.push(`${t}.${c} is in the live database but not documented`);
        }
        return { empty: empty.sort(), onlyLive: [...live.keys()].filter((t) => !doc.has(t)).sort(), onlyDoc: [...doc.keys()].filter((t) => !live.has(t)).sort(), colDiff, counts };
      });
    } finally { await sql.end({ timeout: 5 }); }
  } catch (e) {
    return `failed (${(e as Error).message}); nothing was changed`;
  }
}

async function main() {
  const schema = readSchema();
  const names = schema.tables.map((t) => t.name);
  const out: string[] = [];
  const h = (s: string) => out.push("", `== ${s}`);

  out.push("SCHEMA-REVIEW: whole-schema review of schema app", `Tables: ${names.length}. Database links: ${schema.foreignKeys.length}.`);
  const live = await liveCheck(schema);

  h("1. Empty tables and tables no code touches");
  const users = findTableUsers(names);
  const untouched = names.filter((t) => !users[t].length);
  out.push(`Tables no code touches: ${untouched.length}${untouched.length ? " -> " + untouched.join(", ") : ""}`);
  out.push(`  of which have no planned use in the register: ${untouched.filter((t) => !REGISTER[t]?.plannedUse).length}`);
  if (typeof live === "string") out.push(`Empty tables: live check: ${live}`);
  else out.push(`Empty tables (live): ${live.empty.length}${live.empty.length ? " -> " + live.empty.join(", ") : ""}`);

  h("2. Reference columns without a database link");
  const unlinked = unlinkedReferenceColumns(schema);
  out.push(`Count: ${unlinked.length}`);
  const byTable: Record<string, string[]> = {};
  for (const u of unlinked) (byTable[u.table] ??= []).push(u.column);
  for (const [t, cs] of Object.entries(byTable)) out.push(`  ${t}: ${cs.join(", ")}`);

  h("3. Pairs of tables with near-identical columns (merge candidates; a merge is only right when both point to the same lists)");
  const sets = schema.tables.map((t) => ({ name: t.name, cols: new Set(t.columns.map((c) => c.name)) }));
  const pairs: { a: string; b: string; sim: number; shared: number }[] = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const shared = [...sets[i].cols].filter((c) => sets[j].cols.has(c)).length;
    const union = new Set([...sets[i].cols, ...sets[j].cols]).size;
    const sim = shared / union;
    if (shared >= 2 && sim >= 0.6) pairs.push({ a: sets[i].name, b: sets[j].name, sim, shared });
  }
  pairs.sort((x, y) => y.sim - x.sim);
  out.push(`Count (similarity 60% or more, at least 2 shared columns): ${pairs.length}`);
  for (const p of pairs) out.push(`  ${p.a} / ${p.b}: ${Math.round(p.sim * 100)}% (${p.shared} shared columns)`);

  h("4. Naming-pattern breaks (information only: existing tables are never renamed; the patterns bind new tables)");
  const breaks = names.map((t) => [t, REGISTER[t] ? namingBreak(t, REGISTER[t].kind) : "not in the register"] as const).filter(([, b]) => b);
  out.push(`Count: ${breaks.length} of ${names.length}`);
  for (const [t, b] of breaks) out.push(`  ${t} (${REGISTER[t]?.kind ?? "?"}): ${b}`);

  h("5. Documented schema against the live database");
  if (typeof live === "string") out.push(`live check: ${live}`);
  else {
    out.push(`Tables only in the live database: ${live.onlyLive.length}${live.onlyLive.length ? " -> " + live.onlyLive.join(", ") : ""}`);
    out.push(`Tables only in the documentation: ${live.onlyDoc.length}${live.onlyDoc.length ? " -> " + live.onlyDoc.join(", ") : ""}`);
    out.push(`Column differences: ${live.colDiff.length}`);
    for (const d of live.colDiff) out.push(`  ${d}`);
  }

  h("6. Approvals");
  const noApproval = names.filter((t) => !REGISTER[t]?.approval);
  out.push(`Tables with no recorded approval: ${noApproval.length} of ${names.length}`);
  out.push(`Decisions in docs/decisions.md: ${readDecisions().length}`);
  out.push("", "Next: check each finding against SCHEMA-CHECKLIST and report one plain-English list to the owner (recommendation, effort, risk). Change nothing without the owner's approval of each item.");
  console.log(out.join("\n"));
}

void main();
