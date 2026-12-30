import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WEEKLY_CRON_UTC, isBangkokNight, secondsUntilBangkokMorning } from "./weeklySchedule";
import { nightGuard } from "./nightGuard";

describe("weekly schedule and night window (Bangkok = UTC+7)", () => {
  it("Monday 08:00 Bangkok is Monday 01:00 UTC and the workflow uses exactly that line", () => {
    expect(WEEKLY_CRON_UTC).toBe("0 1 * * 1");
    expect(readFileSync(".github/workflows/weekly-monday.yml", "utf8")).toContain(`cron: "${WEEKLY_CRON_UTC}"`);
  });
  it("night is 00:00-07:59 Bangkok", () => {
    expect(isBangkokNight(new Date("2026-12-01T17:00:00Z"))).toBe(true);  // 00:00 Bangkok
    expect(isBangkokNight(new Date("2026-12-01T00:59:59Z"))).toBe(true);  // 07:59:59 Bangkok
    expect(isBangkokNight(new Date("2026-12-01T01:00:00Z"))).toBe(false); // 08:00 Bangkok
    expect(isBangkokNight(new Date("2026-12-01T16:59:59Z"))).toBe(false); // 23:59:59 Bangkok
  });
  it("the Stripe webhook is never behind the night guard", () => {
    expect(readFileSync("app/api/stripe/webhook/route.ts", "utf8")).not.toMatch(/nightGuard/);
  });
  it("the credit worker may hand in a finished result or a failure at night (complete and fail are not behind the guard)", () => {
    for (const r of ["complete", "fail"]) expect(readFileSync(`app/api/credit-worker/${r}/route.ts`, "utf8"), r).not.toMatch(/nightGuard/);
    for (const r of ["claim", "heartbeat", "status"]) expect(readFileSync(`app/api/credit-worker/${r}/route.ts`, "utf8"), r).toMatch(/nightGuard/);
  });
  it("the Monday newsletter job runs even if an earlier weekly job failed, and a stuck \"sending\" row is retried", () => {
    expect(readFileSync(".github/workflows/weekly-monday.yml", "utf8")).toMatch(/newsletter:[\s\S]*?if: \$\{\{ !cancelled\(\) \}\}/);
    const send = readFileSync("lib/weeklySend.ts", "utf8");
    expect(send).toMatch(/status = 'sending' and at < now\(\) - \$\{STUCK_MINUTES\}/);
    expect(send).toMatch(/!claimed\.length && !retaken\.length/);
  });
  it("the live check only looks for scheduled runs of workflows that still have a schedule; data-watch calls the real domain", () => {
    expect(readFileSync("scripts/nightly-runs-check.mjs", "utf8")).not.toMatch(/file: "link-crawl\.yml"/);
    expect(readFileSync(".github/workflows/data-watch.yml", "utf8")).not.toMatch(/fly\.dev/);
  });
  it("guard answers 503 with Retry-After at night and lets the daytime through", () => {
    const r = nightGuard(new Date("2026-12-01T20:00:00Z"))!; // 03:00 Bangkok
    expect(r.status).toBe(503);
    expect(Number(r.headers.get("Retry-After"))).toBe(5 * 3600);
    expect(nightGuard(new Date("2026-12-01T05:00:00Z"))).toBeNull();
    expect(secondsUntilBangkokMorning(new Date("2026-12-01T00:59:59Z"))).toBe(60);
  });
  it("the live check runs after a successful Deploy to Fly or rollback of main and weekly at the end of the Monday run, and skips the Bangkok night", () => {
    const lc = readFileSync(".github/workflows/nightly-live-check.yml", "utf8");
    expect(lc).toMatch(/workflow_run:\s*\n\s+workflows: \["Deploy to Fly", "Roll back to the previous release"\]\s*\n\s+types: \[completed\]/);
    expect(lc).toMatch(/workflow_run\.conclusion == 'success' && github\.event\.workflow_run\.head_branch == 'main'/);
    expect(lc).toMatch(/workflow_call:/);
    expect(lc).toMatch(/"\$h" -ge 17 \] \|\| \[ "\$h" -lt 1 \]/);
    expect(lc).not.toMatch(/^\s+schedule:/m);
    expect(readFileSync(".github/workflows/weekly-monday.yml", "utf8")).toMatch(/live-check:[\s\S]*?needs: newsletter[\s\S]*?if: \$\{\{ !cancelled\(\) \}\}[\s\S]*?uses: \.\/\.github\/workflows\/nightly-live-check\.yml/);
  });
  it("only weekly-monday and the daily data watch have a schedule (backup.yml is manual only); only the live check has a workflow_run trigger; the server has no timer", () => {
    const daily = ["data-watch.yml"];
    for (const f of daily) expect(/^\s+schedule:/m.test(readFileSync(`.github/workflows/${f}`, "utf8")), `${f} daily schedule`).toBe(true);
    for (const f of readdirSync(".github/workflows")) {
      if (f === "weekly-monday.yml" || daily.includes(f)) continue;
      const s = readFileSync(`.github/workflows/${f}`, "utf8");
      expect(/^\s+schedule:/m.test(s), `${f} schedule`).toBe(false);
      if (f !== "nightly-live-check.yml") expect(/^\s+workflow_run:/m.test(s), `${f} workflow_run`).toBe(false);
    }
    expect(readFileSync("instrumentation-node.ts", "utf8")).not.toMatch(/setInterval/);
  });
});

describe("backup.yml keeps no file on GitHub", () => {
  it("uploads nothing: backups go only to OneDrive", () => {
    expect(readFileSync(".github/workflows/backup.yml", "utf8")).not.toContain("upload-artifact");
  });
});

