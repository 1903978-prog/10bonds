import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error plain ESM script
import { check, codeHash, parseApprovals, GUARDED } from "../scripts/prod-change-gate.mjs";

const ok = (o: Record<string, string> = {}) => {
  const c = { id: "CHG-0001", change: "null 5 stale links in table x, no deletions", wf: "db-link-repair", hash: "abc", rows: "5", rev: "yes, from backup", backup: "https://github.com/o/r/actions/runs/1 restore test passed", rb: "restore the backup run above", by: "Livio 2026-11-11", status: "APPROVED", ...o };
  return `## Production change approvals\n| ID | a |\n| --- |\n| ${c.id} | ${c.change} | ${c.wf} | ${c.hash} | ${c.rows} | ${c.rev} | ${c.backup} | ${c.rb} | ${c.by} | ${c.status} |\n`;
};
const run = (md: string, hash = "abc") => check(md, { workflow: "db-link-repair", approval: "CHG-0001", hash });

describe("production change gate fails closed", () => {
  it("passes a complete approval", () => expect(run(ok())).toEqual([]));
  it("blocks without an id, unknown id, used, unapproved, other workflow, changed code, missing evidence", () => {
    expect(check(ok(), { workflow: "db-link-repair", approval: "", hash: "abc" })).not.toEqual([]);
    expect(check(ok(), { workflow: "db-link-repair", approval: "CHG-0002", hash: "abc" })).not.toEqual([]);
    expect(run(ok({ status: "USED" }))).not.toEqual([]);
    expect(run(ok({ status: "PENDING" }))).not.toEqual([]);
    expect(run(ok({ by: "Claude 2026-11-11" }))).not.toEqual([]);
    expect(run(ok({ wf: "other" }))).not.toEqual([]);
    expect(run(ok(), "different")).not.toEqual([]);
    expect(run(ok({ backup: "none" }))).not.toEqual([]);
    expect(run(ok({ rows: "many" }))).not.toEqual([]);
    expect(run(ok({ rb: "" }))).not.toEqual([]);
  });
  it("the real docs file parses and every guarded workflow hashes", () => {
    expect(parseApprovals(readFileSync("docs/livio-asks.md", "utf8")).length).toBeGreaterThan(0);
    for (const k of Object.keys(GUARDED)) expect(codeHash(k)).toMatch(/^[0-9a-f]{16}$/);
  });
  it("rejects a malformed or injected approval id", () => {
    for (const bad of ["CHG-1; rm -rf /", "$(id)", "CHG-0001\nx", "chg-0001", ""]) expect(check(ok(), { workflow: "db-link-repair", approval: bad, hash: "abc" })).not.toEqual([]);
  });
  it("the repair workflow: inputs only via env, environment approval, evidence, claim, then the write, in that order", () => {
    const y = readFileSync(".github/workflows/db-link-repair.yml", "utf8");
    expect(y).not.toMatch(/\$\{\{\s*inputs\.[a-z_]+\s*\}\}"/); // no input pasted into shell text
    const a = y.slice(y.indexOf("  apply:"));
    expect(a).toContain("environment: production-change");
    const order = ["prod-change-gate.mjs", "/approvals", "backup.yml", "prod-change-claim.mjs", "db-link-repair.ts --apply"].map((t) => a.indexOf(t));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((x, y2) => x - y2)).toEqual(order);
    expect(y).toContain("group: prod-change");
    expect(y.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n")).not.toContain("--allow-deletes");
  });
  it("the drop workflow: gate, environment approval, evidence, claim, then the drop, in that order; never cascade", () => {
    const y = readFileSync(".github/workflows/drop-bond-prices-daily.yml", "utf8");
    expect(y).not.toMatch(/\$\{\{\s*inputs\.[a-z_]+\s*\}\}"/);
    const a = y.slice(y.indexOf("  apply:"));
    expect(a).toContain("environment: production-change");
    const order = ["prod-change-gate.mjs", "/approvals", "backup.yml", "prod-change-claim.mjs", "drop-bond-prices-daily.ts --apply"].map((t2) => a.indexOf(t2));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((x, y2) => x - y2)).toEqual(order);
    expect(y).toContain("group: prod-change");
    expect(y).not.toMatch(/schedule:|push:/);
    const s = readFileSync("scripts/drop-bond-prices-daily.ts", "utf8");
    expect(s).not.toMatch(/cascade\s*[`'"]/i);
    expect(s).toContain("GITHUB_REF !== \"refs/heads/main\"");
  });
  it("the claim step needs both backup and restore freshness and a single-use insert", () => {
    const c = readFileSync("scripts/prod-change-claim.mjs", "utf8");
    for (const t of ["backup_last_ok_at", "backup_restore_test_ok_at", "on conflict (key) do nothing", "GITHUB_RUN_ATTEMPT"]) expect(c).toContain(t);
  });
});

// Every manual workflow that can change production data must go through the gate, and no new one may appear unguarded.
describe("no unguarded production-change entry point", () => {
  const wfs = readdirSync(".github/workflows").filter((n) => n.endsWith(".yml"));
  const risky = /(--apply|--allow-deletes|repair|migrate|backfill|purge|wipe|truncate|reset-)/i;
  it("workflows that run repair-like scripts reference the gate", () => {
    const bad = wfs.filter((n) => { const y = readFileSync(join(".github/workflows", n), "utf8"); const runs = y.split("\n").filter((l) => /(npx|node|bash|vite-node)\s/.test(l) && !l.trim().startsWith("#")).join("\n"); return risky.test(runs) && !y.includes("prod-change-gate.mjs"); });
    expect(bad).toEqual([]);
  });
  it("repair-like scripts are registered as guarded", () => {
    const guarded = new Set(Object.values(GUARDED as Record<string, string[]>).flat());
    const bad = readdirSync("scripts").filter((n) => /(repair|migrate|backfill|purge|wipe)/i.test(n) && !guarded.has("scripts/" + n));
    expect(bad).toEqual([]);
  });
});

// Static scan: no DROP TABLE/SCHEMA/COLUMN, TRUNCATE, or unbounded DELETE/UPDATE in app or script code outside this reviewed allowlist.
const UNBOUNDED_OK = new Set(["lib/bestTable.ts"]); // derived table, rebuilt in the same transaction
const files = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return n === "node_modules" || n.startsWith(".") ? [] : statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|mjs|sh)$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : []; });
describe("no destructive SQL slips into app or script code", () => {
  const all = ["lib", "scripts", "app"].flatMap(files);
  it("no DROP TABLE/SCHEMA/COLUMN or TRUNCATE (restore scratch script only)", () => {
    const bad = all.filter((f) => f !== "scripts/backup-accounts.sh" && f !== "scripts/drop-bond-prices-daily.ts" && /\b(drop\s+(table|schema|column)|truncate\s+(table\s+)?(app\.|[a-z_]+\s*[;`'"]))/i.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
  it("every DELETE and UPDATE statement has a WHERE", () => {
    const bad: string[] = [];
    for (const f of all) {
      if (UNBOUNDED_OK.has(f)) continue;
      const src = readFileSync(f, "utf8").replace(/\$\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g, "?");
      for (const m of src.matchAll(/\b(delete\s+from\s+app\.\w+|update\s+app\.\w+\s+(?:\w+\s+)?set)\b([^`"]*)/gi)) if (!/\bwhere\b/i.test(m[2])) bad.push(`${f}: ${m[0].slice(0, 60)}`);
    }
    expect(bad).toEqual([]);
  });
});

// Strict, mutation-checked rules for the drop workflow (DEC-0005). `dropProblems` returns what is wrong; the real files must have none,
// and every mutation below (what a careless edit could do) must be caught.
const dropProblems = (y: string, s: string): string[] => {
  const p: string[] = [];
  const lines = y.split("\n").filter((l) => !l.trim().startsWith("#"));
  const code = lines.join("\n");
  const on = code.slice(code.indexOf("\non:") + 1, code.indexOf("\nconcurrency:"));
  const keys = [...on.matchAll(/^  ([a-z_]+):/gm)].map((m) => m[1]);
  if (keys.join(",") !== "workflow_dispatch") p.push(`on: must be exactly workflow_dispatch, got ${keys.join(",")}`);
  if (/^\s*(schedule|push|pull_request\w*|workflow_run|workflow_call):/m.test(on)) p.push("extra trigger");
  const a = code.slice(code.indexOf("\n  apply:"));
  if (!/^ {4}if: inputs\.mode == 'apply'$/m.test(a)) p.push("apply job lacks if: inputs.mode == 'apply'");
  if (!/^ {4}environment: production-change$/m.test(a)) p.push("apply job lacks environment");
  if ((code.match(/prod-change-gate\.mjs --workflow drop-bond-prices-daily --approval "\$APPROVAL_ID"$/gm) ?? []).length !== 2) p.push("gate must run twice, with nothing appended");
  if (!/\[ "\$n" -ge 1 \] \|\| \{ echo "BLOCKED: no environment approval recorded for this run"; exit 1; \}$/m.test(a)) p.push("approvals must be -ge 1 and block");
  if (!/\[ "\$age" -le 93600 \] \|\| \{ echo "BLOCKED: backup older than 26 h"; exit 1; \}$/m.test(a)) p.push("backup limit must be 93600 s and block");
  if (/\|\|\s*true|continue-on-error|set \+e/.test(code)) p.push("failure is swallowed");
  if (!/^ {2}group: prod-change$/m.test(code) || !/cancel-in-progress: false/.test(code)) p.push("concurrency");
  if (!/^const TABLE = "app\.bond_prices_daily";$/m.test(s)) p.push('TABLE must be the literal "app.bond_prices_daily"');
  if (/process\.env\.[A-Z_]*(TABLE|NAME)/.test(s)) p.push("table name must not come from the environment");
  if (!s.includes("const unsafe = !before.present || before.rows !== 0 || before.links !== 0 || before.views !== 0;")) p.push("pre-check lost a condition");
  if (!s.includes("if (inTx.rows !== 0 || inTx.links !== 0 || inTx.views !== 0) throw")) p.push("in-transaction check lost a condition");
  if (!s.includes('GITHUB_REF !== "refs/heads/main"') || !s.includes("process.env.GITHUB_ACTIONS !== \"true\"")) p.push("apply guard");
  if (/cascade\s*[`'"]/i.test(s)) p.push("cascade");
  if ((s.match(/drop table \$\{TABLE\}/g) ?? []).length !== 1) p.push("exactly one drop statement on TABLE");
  return p;
};
describe("drop workflow guard is strict (mutation-checked)", () => {
  const y = readFileSync(".github/workflows/drop-bond-prices-daily.yml", "utf8");
  const s = readFileSync("scripts/drop-bond-prices-daily.ts", "utf8");
  const swap = (src: string, from: string | RegExp, to: string) => { const out = src.replace(from, to); expect(out, `mutation did not apply: ${String(from)}`).not.toBe(src); return out; };
  it("the real files have no problems", () => expect(dropProblems(y, s)).toEqual([]));
  const wf: Array<[string, (t: string) => string]> = [
    ["pull_request trigger added", (t) => swap(t, "on:\n  workflow_dispatch:", "on:\n  pull_request:\n  workflow_dispatch:")],
    ["schedule added", (t) => swap(t, "on:\n  workflow_dispatch:", "on:\n  schedule:\n    - cron: '0 3 * * *'\n  workflow_dispatch:")],
    ["backup limit raised", (t) => swap(t, "93600", "9360000")],
    ["approvals -ge 0", (t) => swap(t, '"$n" -ge 1', '"$n" -ge 0')],
    ["|| true on the gate call", (t) => swap(t, /(--approval "\$APPROVAL_ID")\n/, '$1 || true\n')],
    ["apply job runs on check", (t) => swap(t, "    if: inputs.mode == 'apply'\n", "")],
    ["environment click removed", (t) => swap(t, "    environment: production-change\n", "")],
    ["concurrency cancels", (t) => swap(t, "cancel-in-progress: false", "cancel-in-progress: true")],
  ];
  for (const [name, f] of wf) it(`workflow mutation is caught: ${name}`, () => expect(dropProblems(f(y), s).length).toBeGreaterThan(0));
  const sc: Array<[string, (t: string) => string]> = [
    ["rows guard removed (pre-check)", (t) => swap(t, "before.rows !== 0 || ", "")],
    ["views guard removed (pre-check)", (t) => swap(t, " || before.views !== 0;", ";")],
    ["links guard removed (in transaction)", (t) => swap(t, "inTx.links !== 0 || ", "")],
    ["rows guard removed (in transaction)", (t) => swap(t, "inTx.rows !== 0 || ", "")],
    ["table name from the environment", (t) => swap(t, 'const TABLE = "app.bond_prices_daily";', 'const TABLE = process.env.DROP_TABLE ?? "app.bond_prices_daily";')],
    ["another table", (t) => swap(t, 'const TABLE = "app.bond_prices_daily";', 'const TABLE = "app.users";')],
    ["cascade added", (t) => swap(t, "drop table ${TABLE}`", "drop table ${TABLE} cascade`")],
    ["main-only guard removed", (t) => swap(t, 'process.env.GITHUB_REF !== "refs/heads/main" || ', "")],
  ];
  for (const [name, f] of sc) it(`script mutation is caught: ${name}`, () => expect(dropProblems(y, f(s)).length).toBeGreaterThan(0));
});
