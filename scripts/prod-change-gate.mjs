#!/usr/bin/env node
// Fail-closed gate for any manual production data change (repair, bulk update, destructive migration, TRUNCATE, DROP).
// Usage: node scripts/prod-change-gate.mjs --workflow <key> --approval <ID>     verify; exit 1 unless approved
//        node scripts/prod-change-gate.mjs --workflow <key> --hash               print the code hash to put in the approval row
// An approval lives in docs/livio-asks.md, section "Production change approvals", and is bound to the exact code
// (content hash of the files that run), single-use (status APPROVED -> USED after the run), and must record every field below.
import { readFileSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

// Every workflow/script that can change production data must be listed here with the files whose content defines the change.
export const GUARDED = {
  "db-link-repair": ["scripts/db-link-repair.ts", "scripts/db-link-repair-sql.ts", "lib/dbLinks.ts", "lib/dbLinkRepairSql.ts", ".github/workflows/db-link-repair.yml", "scripts/prod-change-gate.mjs", "scripts/prod-change-claim.mjs", "scripts/accounts-url.mjs", "lib/pgUrl.ts", "vitest.config.ts", "package.json", "package-lock.json"],
  "drop-bond-prices-daily": ["scripts/drop-bond-prices-daily.ts", ".github/workflows/drop-bond-prices-daily.yml", "scripts/prod-change-gate.mjs", "scripts/prod-change-claim.mjs", "scripts/accounts-url.mjs", "lib/pgUrl.ts", "vitest.config.ts", "package.json", "package-lock.json"],
};
const HEADER = ["id", "exact change", "workflow", "code hash", "est. rows", "reversible", "backup + restore evidence", "rollback plan", "approved by / date", "status"];

export function codeHash(workflow, read = (p) => readFileSync(p, "utf8")) {
  const files = GUARDED[workflow];
  if (!files) throw new Error(`unknown guarded workflow: ${workflow}`);
  const h = createHash("sha256");
  for (const f of files) h.update(f + "\n" + read(f) + "\n");
  return h.digest("hex").slice(0, 16);
}

export function parseApprovals(md) {
  const start = md.indexOf("## Production change approvals");
  if (start < 0) return [];
  const rest = md.slice(start + 10);
  const end = rest.search(/\n## /);
  const body = end < 0 ? rest : rest.slice(0, end);
  return body.split("\n").filter((l) => l.startsWith("|") && !/^\|\s*-/.test(l)).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()))
    .filter((c) => c.length === HEADER.length && c[0].toLowerCase() !== "id");
}

export function check(md, { workflow, approval, hash }) {
  const errors = [];
  if (!/^CHG-\d{4}$/.test(approval ?? "")) return ["approval id must look like CHG-0001"];
  const row = parseApprovals(md).find((c) => c[0] === approval);
  if (!row) return [`approval ${approval} is not recorded in docs/livio-asks.md`];
  const [, change, wf, rowHash, rows, reversible, backup, rollback, by, status] = row;
  if (status !== "APPROVED") errors.push(`status is "${status}", must be APPROVED (single-use)`);
  if (!/livio/i.test(by) || !/\d{4}-\d{2}-\d{2}/.test(by)) errors.push('"approved by / date" must name Livio and an ISO date (the text is a record; proof is the environment approval click and the claim, checked in the workflow)');
  if (wf !== workflow) errors.push(`approval is for workflow "${wf}", not "${workflow}"`);
  if (rowHash !== hash) errors.push(`code changed since approval (approved ${rowHash}, current ${hash})`);
  if (change.length < 20) errors.push("exact change list missing");
  if (!/^\d+$/.test(rows.replace(/[,~\s]/g, ""))) errors.push("estimated affected rows must be a number");
  if (reversible.length < 3) errors.push("reversibility missing");
  if (!/actions\/runs\/\d+/.test(backup) || !/restore/i.test(backup)) errors.push("backup evidence needs a run URL and the word restore (restore test result)");
  if (rollback.length < 10) errors.push("rollback plan missing");
  return errors;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
if (!isMain && !process.env.VITEST) { console.error("BLOCKED: gate was not run as a command"); process.exit(1); }
if (isMain) {
  const a = process.argv.slice(2);
  const get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const workflow = get("--workflow");
  try {
    const hash = codeHash(workflow);
    if (a.includes("--hash")) { console.log(hash); process.exit(0); }
    // The approval is read from origin/main (not from the ref being run), so a branch cannot approve itself.
    let doc;
    try { execFileSync("git", ["fetch", "-q", "origin", "main"]); doc = execFileSync("git", ["show", "origin/main:docs/livio-asks.md"], { encoding: "utf8" }); }
    catch { throw new Error("cannot read docs/livio-asks.md from origin/main"); }
    if (process.env.GITHUB_ACTIONS && process.env.GITHUB_REF !== "refs/heads/main") throw new Error("production changes run only from main");
    const errors = check(doc, { workflow, approval: get("--approval"), hash });
    if (errors.length) { console.error("BLOCKED: production change not approved.\n- " + errors.join("\n- ")); process.exit(1); }
    console.log(`OK: approval ${get("--approval")} valid for ${workflow} (code ${hash}).`);
  } catch (e) { console.error("BLOCKED: " + e.message); process.exit(1); }
}
