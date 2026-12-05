// Cost programme (05 Dec 2026): the Lenovo worker's idle asks are answered from memory, and any admin action clears that memory.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { forgetWorkerMemo, markWorkerIdle, workerIdleCached } from "./creditResearchDb";

describe("worker memory", () => {
  it("'no job waiting' is remembered until an admin action clears it", () => {
    forgetWorkerMemo();
    expect(workerIdleCached()).toBe(false);
    markWorkerIdle();
    expect(workerIdleCached()).toBe(true);
    forgetWorkerMemo();
    expect(workerIdleCached()).toBe(false);
  });
  it("the claim route answers an idle ask from memory before it claims, and every admin action clears the memory", () => {
    const claim = readFileSync("app/api/credit-worker/claim/route.ts", "utf8");
    expect(claim.indexOf("workerIdleCached()")).toBeGreaterThan(claim.indexOf("isPaused()"));
    expect(claim.indexOf("workerIdleCached()")).toBeLessThan(claim.indexOf("claimJob(workerId)"));
    expect(claim).toContain("markWorkerIdle()");
    const admin = readFileSync("app/api/admin/credit-research/route.ts", "utf8");
    expect(admin.indexOf("forgetWorkerMemo()")).toBeGreaterThan(admin.indexOf("export async function POST"));
    expect(admin.indexOf("forgetWorkerMemo()")).toBeLessThan(admin.indexOf('case "pause"'));
  });
  it("a revoke and a pause switch clear the memory in the database module", () => {
    const db = readFileSync("lib/creditResearchDb.ts", "utf8");
    const revoke = db.slice(db.indexOf("export async function revokeWorkerTokens"), db.indexOf("export async function tokenValid"));
    expect(revoke).toContain("forgetWorkerMemo()");
    const set = db.slice(db.indexOf("export async function setPaused"), db.indexOf("const clean"));
    expect(set).toContain("forgetWorkerMemo()");
  });
});
