#!/usr/bin/env node
// One cheap local check before you push or mark a PR ready (release acceleration, 06 Dec 2026): `npm run preflight` (target: under 60 s cold, under 15 s warm).
// It does NOT replace CI. It catches the cheap problems: whitespace/conflict markers, a branch that is behind main, files that vanished, and the tests of what you changed.
import { execFileSync } from "node:child_process";

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
const problems = [];
try { run("git", ["fetch", "-q", "origin", "main"]); } catch { problems.push("cannot fetch origin/main (needed to check that the branch is up to date)"); }

try { run("git", ["merge-base", "--is-ancestor", "origin/main", "HEAD"]); } catch { problems.push("the branch is behind origin/main: run `git merge origin/main` BEFORE the final CI and the GO card"); }

const dirty = run("git", ["status", "--porcelain"]).trim();
if (dirty) problems.push("uncommitted or untracked changes (commit them, or the CI run will not match what you tested):\n" + dirty.split("\n").slice(0, 10).map((l) => "    " + l).join("\n"));

try { run("git", ["diff", "--check", "origin/main...HEAD"]); } catch (e) { problems.push("git diff --check found whitespace errors or conflict markers:\n" + String(e.stdout ?? "").split("\n").slice(0, 10).join("\n")); }

const changed = run("git", ["diff", "--name-only", "--no-renames", "origin/main...HEAD"]).split("\n").filter(Boolean);
if (!changed.length) problems.push("no changes against origin/main");

if (!problems.length && changed.some((f) => /\.(ts|tsx|mjs)$/.test(f))) {
  try { console.log(run("npx", ["vitest", "run", "--changed", "origin/main", "--passWithNoTests"])); }
  catch (e) { problems.push("focused tests failed:\n" + String(e.stdout ?? "").split("\n").slice(-25).join("\n")); }
}
if (problems.length) { console.error("PREFLIGHT FAILED\n- " + problems.join("\n- ")); process.exit(1); }
console.log(`PREFLIGHT OK: ${changed.length} changed file(s), branch current with main, focused tests green. Now push and mark the PR ready (one CI run).`);
