import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Release acceleration (06 Dec 2026): reuse the CI that passed on the exact approved code; fail closed when evidence is missing or does not match.
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
type Facts = { isAncestor: (a: string, b: string) => boolean; changedFiles: (a: string, b: string) => string[]; parents: (s: string) => string[]; checkConclusion: (s: string) => string | null };
async function ev() {
  const p = "../scripts/release-evidence.mjs";
  return (await import(/* @vite-ignore */ p)) as {
    evidenceErrors: (o: { approved: string; sha: string; requireMerge?: boolean }, f: Facts) => string[];
    addedRowShas: (d: string) => { errors: string[]; shas: string[] };
    apiCheckConclusion: (sha: string, o: Record<string, unknown>) => Promise<string | null>;
  };
}
const A = "a".repeat(40), M = "b".repeat(40);
const facts = (o: Partial<Facts> = {}): Facts => ({ isAncestor: () => true, changedFiles: () => ["docs/livio-asks.md"], parents: () => ["p1", "p2"], checkConclusion: () => "success", ...o });

describe("deploy evidence (instead of a second full CI)", () => {
  it("accepts: approved code is an ancestor of a merge commit, only the approval doc changed, CI succeeded on the approved code", async () => {
    expect((await ev()).evidenceErrors({ approved: A, sha: M }, facts())).toEqual([]);
  });
  it("accepts the approved commit itself", async () => {
    expect((await ev()).evidenceErrors({ approved: A, sha: A }, facts({ parents: () => ["p1"] }))).toEqual([]);
  });
  it("rejects a squash or rebase (approved code is not an ancestor)", async () => {
    expect((await ev()).evidenceErrors({ approved: A, sha: M }, facts({ isAncestor: () => false })).join()).toMatch(/not an ancestor/);
  });
  it("rejects any other file changed after the approval", async () => {
    expect((await ev()).evidenceErrors({ approved: A, sha: M }, facts({ changedFiles: () => ["docs/livio-asks.md", "lib/bonds.ts"] })).length).toBeGreaterThan(0);
  });
  it("rejects a descendant that is not a merge commit", async () => {
    expect((await ev()).evidenceErrors({ approved: A, sha: M }, facts({ parents: () => ["p1"] })).join()).toMatch(/not a merge commit/);
  });
  it("blocks when CI evidence is missing, failed or still running", async () => {
    for (const c of [null, "failure", "cancelled", "in_progress"]) expect((await ev()).evidenceErrors({ approved: A, sha: M }, facts({ checkConclusion: () => c })).join()).toMatch(/no successful "checks" run/);
  });
  it("blocks when a SHA is missing or short", async () => {
    expect((await ev()).evidenceErrors({ approved: "", sha: M }, facts()).length).toBe(1);
    expect((await ev()).evidenceErrors({ approved: A, sha: "abc" }, facts()).length).toBe(1);
  });
});

describe("approval-row-only commit (CI fast path)", () => {
  const row = (sha = A) => `+| REL-0020 | 10bonds | deploy | ${sha} | #1 scope | Livio, 06 Dec 2026 (card) | APPROVED |`;
  it("accepts one added approval row and returns its code SHA", async () => {
    expect((await ev()).addedRowShas(`@@ -1 +1,2 @@\n${row()}\n`)).toEqual({ errors: [], shas: [A] });
  });
  it("rejects a removed or edited line, a non-row line, and an empty change", async () => {
    expect((await ev()).addedRowShas(`-| REL-0001 | x |\n${row()}`).errors.length).toBe(1);
    expect((await ev()).addedRowShas(`${row()}\n+Some other text`).errors.length).toBe(1);
    expect((await ev()).addedRowShas("@@ -1 +1 @@\n").errors.length).toBe(1);
  });
  it("row evidence uses the same ancestor and CI rules (requireMerge off: a row commit is a plain commit)", async () => {
    const f = facts({ parents: () => ["p1"] });
    expect((await ev()).evidenceErrors({ approved: A, sha: M, requireMerge: false }, f)).toEqual([]);
    expect((await ev()).evidenceErrors({ approved: A, sha: M, requireMerge: false }, { ...f, checkConclusion: () => null }).length).toBe(1);
  });
  it("the API check accepts only completed successful 'checks' runs and nothing without a token", async () => {
    const mk = (runs: unknown[]) => async () => ({ ok: true, json: async () => ({ check_runs: runs }) }) as unknown as Response;
    const o = { repo: "o/r", token: "t" };
    const f = await ev();
    expect(await f.apiCheckConclusion(A, { ...o, fetchImpl: mk([{ name: "checks", status: "completed", conclusion: "success", app: { slug: "github-actions" } }, { name: "other", status: "completed", conclusion: "failure" }]) })).toBe("success");
    expect(await f.apiCheckConclusion(A, { ...o, fetchImpl: mk([{ name: "checks", status: "completed", conclusion: "failure", app: { slug: "github-actions" } }]) })).toBe("failure");
    expect(await f.apiCheckConclusion(A, { ...o, fetchImpl: mk([{ name: "checks", status: "in_progress", conclusion: null, app: { slug: "github-actions" } }]) })).toBe("in_progress");
    expect(await f.apiCheckConclusion(A, { ...o, fetchImpl: mk([]) })).toBeNull();
    expect(await f.apiCheckConclusion(A, { ...o, fetchImpl: mk([{ name: "checks", status: "completed", conclusion: "success", app: { slug: "evil-app" } }]) })).toBeNull();
    expect(await f.apiCheckConclusion(A, { repo: "o/r", token: "", fetchImpl: mk([]) })).toBeNull();
  });
});

describe("workflows wire the evidence in and keep the required check", () => {
  const ci = read(".github/workflows/ci.yml"), deploy = read(".github/workflows/deploy.yml");
  it("ci.yml keeps the job name 'checks' and runs the row validator before any npm install", () => {
    expect(ci).toMatch(/\n  checks:\n/);
    expect(ci).toContain("release-evidence.mjs row");
    expect(ci).toContain("git archive origin/main scripts");
    expect(ci.indexOf("release-evidence.mjs row")).toBeLessThan(ci.indexOf("npm ci"));
    expect(ci).toMatch(/npm ci[\s\S]*steps\.fast\.outputs\.fast != 'true'|steps\.fast\.outputs\.fast != 'true'[\s\S]*npm ci/);
  });
  it("deploy.yml checks existing CI evidence for owner-GO releases and runs full CI only for AUTO ids", () => {
    expect(deploy).toContain("\"$EV\" deploy --sha");
    expect(deploy).toMatch(/test:\n\s+needs: gate\n\s+if: startsWith\(inputs\.approval_id, 'AUTO-'\)/);
    expect(deploy).toContain("needs.test.result == 'skipped'");
  });
});
