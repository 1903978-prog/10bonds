import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain script without types
import { buildCheckSql, compareChecks } from "../scripts/backup-check.mjs";

describe("restore test content check", () => {
  const out = (rows: string[]) => [...rows, "end", ""].join("\n");
  const live = ["table|users|2|aaa", "table|bes_runs|1|bbb", "fk|bes_bonds.run_fkey|valid|0", "fk|bes_bonds.code_fkey|notvalid|3"];
  const run = (copy: string[]) => compareChecks(out(live), out(copy)) as { ok: boolean; errors: string[] };
  const swap = (from: string, to: string) => live.map((l) => (l === from ? to : l));

  it("passes an identical copy, including old orphans under a NOT VALID key", () => {
    expect(run(live)).toMatchObject({ ok: true, errors: [] });
  });
  it("fails on damaged content with the same row count", () => {
    expect(run(swap("table|users|2|aaa", "table|users|2|zzz")).errors).toEqual(["CONTENT DIFFERS table users"]);
  });
  it("fails on row count, missing table and orphan rows", () => {
    expect(run(swap("table|users|2|aaa", "table|users|1|aaa")).errors).toEqual(["ROWS DIFFER table users: 2 / 1"]);
    expect(run(live.slice(1)).errors).toEqual(["MISSING table users"]);
    expect(run(swap("fk|bes_bonds.run_fkey|valid|0", "fk|bes_bonds.run_fkey|valid|1")).errors).toEqual(["ORPHAN ROWS fk bes_bonds.run_fkey: 1"]);
    expect(run(swap("fk|bes_bonds.code_fkey|notvalid|3", "fk|bes_bonds.code_fkey|notvalid|4")).ok).toBe(false);
  });
  it("fails on a cut-off or empty output", () => {
    expect(compareChecks(out(live), live.join("\n")).ok).toBe(false);
    expect(compareChecks(out([]), out([])).ok).toBe(false);
  });
  it("builds SQL that reads every table and foreign key of the schema", () => {
    const sql = buildCheckSql("app") as string;
    expect(sql).toContain("pg_catalog.pg_tables where schemaname = 'app'");
    expect(sql).toContain("f.contype = 'f'");
    expect(sql).toContain("collate \"C\"");
    expect(sql.trimEnd().endsWith("select 'end';")).toBe(true);
    expect(() => buildCheckSql("app'; --")).toThrow();
  });
  it("the restore test script uses the check, with one snapshot for dump and live side", () => {
    const sh = readFileSync("scripts/backup-accounts.sh", "utf8");
    expect(sh).toContain("pg_export_snapshot()");
    expect(sh).toContain('--snapshot="$snapshot"');
    expect(sh).toContain('compare "$work/live.txt" "$work/restored.txt"');
  });
});
