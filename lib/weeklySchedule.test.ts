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
  it("guard answers 503 with Retry-After at night and lets the daytime through", () => {
    const r = nightGuard(new Date("2026-12-01T20:00:00Z"))!; // 03:00 Bangkok
    expect(r.status).toBe(503);
    expect(Number(r.headers.get("Retry-After"))).toBe(5 * 3600);
    expect(nightGuard(new Date("2026-12-01T05:00:00Z"))).toBeNull();
    expect(secondsUntilBangkokMorning(new Date("2026-12-01T00:59:59Z"))).toBe(60);
  });
  it("only weekly-monday, the daily backup and the daily data watch have a schedule; none has a workflow_run trigger; the server has no timer", () => {
    const daily = ["backup.yml", "data-watch.yml"];
    for (const f of daily) expect(/^\s+schedule:/m.test(readFileSync(`.github/workflows/${f}`, "utf8")), `${f} daily schedule`).toBe(true);
    for (const f of readdirSync(".github/workflows")) {
      if (f === "weekly-monday.yml" || daily.includes(f)) continue;
      const s = readFileSync(`.github/workflows/${f}`, "utf8");
      expect(/^\s+schedule:/m.test(s), `${f} schedule`).toBe(false);
      expect(/^\s+workflow_run:/m.test(s), `${f} workflow_run`).toBe(false);
    }
    expect(readFileSync("instrumentation-node.ts", "utf8")).not.toMatch(/setInterval/);
  });
});
