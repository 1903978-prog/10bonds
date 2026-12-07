#!/usr/bin/env node
// Release evidence (release acceleration, 06 Dec 2026). Fail-closed checks that REUSE the CI that already passed on the exact approved code,
// instead of running the whole CI again for an approval-row-only commit or for the deploy. No secrets; reads git history and the GitHub check-runs API.
//   node scripts/release-evidence.mjs row    --head <sha>                  (ci.yml, approval-row-only commit: fast path)
//   node scripts/release-evidence.mjs deploy --sha <sha> --approval REL-0001   (deploy.yml, instead of a second full CI)
// Rules: the approved code SHA must be an ancestor of the commit, only docs/livio-asks.md may differ, that SHA must have a successful "checks" run,
// and a deploy must be a merge commit (a squash or rebase changes the SHA and is refused). Anything missing or unreadable = blocked.
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { APPROVAL_ONLY_FILES, approvedSha, readMainDoc, sameCode } from "./release-approvals.mjs";

export const REQUIRED_CHECK = "checks";
const HEX40 = /^[0-9a-f]{40}$/;

/** Pure rules. facts = { approved, sha, isAncestor(a,b), changedFiles(a,b), parents(sha) -> string[], checkConclusion(sha) -> "success" | other | null } */
export function evidenceErrors({ approved, sha, requireMerge = true }, facts) {
  const errors = [];
  if (!HEX40.test(String(approved ?? ""))) return ["the approved code SHA is missing or not a full 40-character SHA"];
  if (!HEX40.test(String(sha ?? ""))) return ["the commit is missing or not a full 40-character SHA"];
  if (!sameCode(approved, sha, facts)) errors.push(`approved code ${approved.slice(0, 12)} is not an ancestor of ${sha.slice(0, 12)}, or more than ${APPROVAL_ONLY_FILES.join(", ")} changed after it (squash and rebase merges are not allowed: use a merge commit)`);
  else if (requireMerge && approved !== sha && facts.parents(sha).length < 2) errors.push(`${sha.slice(0, 12)} is not a merge commit (squash, rebase and fast-forward are not allowed for an owner-GO release)`);
  const c = facts.checkConclusion(approved);
  if (c !== "success") errors.push(`no successful "${REQUIRED_CHECK}" run for the approved code ${approved.slice(0, 12)} (found: ${c ?? "none"})`);
  return errors;
}

/** The only change a row-only commit may make: added approval-table rows. Returns the added rows' SHAs, or errors. */
export function addedRowShas(diffText) {
  const errors = [], shas = [];
  for (const l of diffText.split("\n")) {
    if (!l || l.startsWith("+++") || l.startsWith("---") || l.startsWith("@@") || l.startsWith("diff ") || l.startsWith("index ") || l.startsWith("new file") || l.startsWith("deleted file")) continue;
    if (l.startsWith("-")) { errors.push("a line of docs/livio-asks.md was removed or edited (only new approval rows may be added)"); continue; }
    if (!l.startsWith("+")) continue;
    const cells = l.slice(1).split("|").slice(1, -1).map((c) => c.trim());
    if (cells.length === 7 && /^REL-\d{4}$/.test(cells[0]) && HEX40.test(cells[3])) shas.push(cells[3]);
    else if (l.slice(1).trim() !== "") errors.push(`an added line is not an approval row: ${l.slice(0, 80)}`);
  }
  if (!shas.length && !errors.length) errors.push("no approval row was added");
  return { errors, shas };
}

const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
export const gitFacts = (checkConclusion) => ({
  isAncestor: (a, b) => { try { execFileSync("git", ["merge-base", "--is-ancestor", a, b], { stdio: "ignore" }); return true; } catch { return false; } },
  changedFiles: (a, b) => git(["diff", "--name-only", "--no-renames", "--no-ext-diff", a, b]).split("\n").filter(Boolean),
  parents: (s) => git(["rev-list", "--parents", "-n", "1", s]).trim().split(/\s+/).slice(1),
  checkConclusion,
});

export async function apiCheckConclusion(sha, { repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN, fetchImpl = fetch } = {}) {
  if (!repo || !token) return null;
  const r = await fetchImpl(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs?filter=latest&per_page=100`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
  if (!r.ok) return null;
  // only runs made by GitHub Actions count: another app or token cannot post a fake "checks" success
  const runs = ((await r.json()).check_runs ?? []).filter((c) => c.name === REQUIRED_CHECK && c.app?.slug === "github-actions");
  if (!runs.length) return null;
  return runs.every((c) => c.status === "completed" && c.conclusion === "success") ? "success" : runs.map((c) => c.conclusion ?? c.status).join(",");
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
if (isMain) {
  const a = process.argv.slice(2), mode = a[0];
  const get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const stop = (errs) => { console.error("BLOCKED: release evidence missing or inconsistent.\n- " + errs.join("\n- ")); process.exit(1); };
  try {
    const concl = new Map();
    const lookup = async (s) => { if (!concl.has(s)) concl.set(s, await apiCheckConclusion(s)); return concl.get(s); };
    if (mode === "row") {
      const head = get("--head") ?? "";
      if (!HEX40.test(head)) stop(["--head must be a full 40-character SHA"]);
      const files = git(["diff", "--name-only", "--no-renames", `${head}^`, head]).split("\n").filter(Boolean);
      if (files.length !== 1 || files[0] !== "docs/livio-asks.md") stop([`the latest commit changes ${files.join(", ") || "nothing"}, not only docs/livio-asks.md`]);
      const rows = addedRowShas(git(["diff", "-U0", "--no-renames", `${head}^`, head, "--", "docs/livio-asks.md"]));
      if (rows.errors.length) stop(rows.errors);
      const errs = [];
      for (const approved of rows.shas) {
        const c = await lookup(approved);
        errs.push(...evidenceErrors({ approved, sha: head, requireMerge: false }, gitFacts(() => c)));
      }
      if (errs.length) stop(errs);
      console.log(`OK: approval-row-only commit ${head.slice(0, 12)}; the approved code already passed "${REQUIRED_CHECK}". Full CI is not repeated.`);
    } else if (mode === "deploy") {
      const sha = get("--sha") ?? process.env.GITHUB_SHA ?? "", approval = get("--approval") ?? "";
      const approved = approvedSha(readMainDoc(), approval);
      const c = approved ? await lookup(approved) : null;
      const errs = evidenceErrors({ approved, sha }, gitFacts(() => c));
      if (errs.length) stop(errs);
      console.log(`OK: ${approval}: approved code ${approved.slice(0, 12)} passed "${REQUIRED_CHECK}" and is inside ${sha.slice(0, 12)}. Full CI is not repeated.`);
    } else stop(["usage: row --head <sha> | deploy --sha <sha> --approval REL-0001"]);
  } catch (e) { stop([e.message]); }
}
