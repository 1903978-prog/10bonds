import { describe, expect, it } from "vitest";
import { backupLevel, centralBackupStatus, statusOf } from "./centralBackup";

const status = { centralBackup: { apps: { "10bonds": { validatedAt: "2026-12-21T07:09:04.105Z", ok: false }, nexus: { validatedAt: "2026-12-28T07:48:40.625Z", ok: true } } } };
const reply = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
const NOW = Date.parse("2026-12-22T00:00:00Z");

describe("central backup status", () => {
  it("reads the 10bonds entry only, with its last run's result", () => {
    expect(statusOf(status)).toEqual({ validatedAt: "2026-12-21T07:09:04.105Z", failed: true });
  });
  it("is red for a failed last run however recent the last good backup is, and for an old one", () => {
    expect(backupLevel(statusOf(status), NOW)).toBe("red");
    const good = { validatedAt: "2026-12-21T07:09:04.105Z", failed: false };
    expect(backupLevel(good, NOW)).toBe("ok");
    expect(backupLevel(good, NOW + 9 * 86_400_000)).toBe("red");
    expect(backupLevel({ validatedAt: null, failed: true }, NOW)).toBe("red");
  });
  it("says unknown, never ok, for a missing entry, a bad date, a wrong shape or an unreachable page", async () => {
    for (const body of [{ centralBackup: { apps: {} } }, { centralBackup: { apps: { "10bonds": { validatedAt: "not a date" } } } }, null])
      expect(statusOf(body)).toEqual({ validatedAt: null, failed: null });
    for (const f of [reply(status, false), (async () => { throw new Error("down"); }) as unknown as typeof fetch]) {
      const s = await centralBackupStatus(f);
      expect(s).toEqual({ validatedAt: null, failed: null });
      expect(backupLevel(s, NOW)).toBe("unknown");
    }
    expect((await centralBackupStatus(reply(status))).failed).toBe(true);
  });
});
