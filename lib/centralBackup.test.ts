import { describe, expect, it } from "vitest";
import { centralBackupValidatedAt, validatedAtOf } from "./centralBackup";

const status = { centralBackup: { apps: { "10bonds": { validatedAt: "2026-12-14T02:37:49.475Z", ok: false }, nexus: { validatedAt: "2026-12-14T02:37:22.357Z" } } } };
const reply = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

describe("central backup status", () => {
  it("reads the 10bonds entry only, even when its code check is not ok", () => {
    expect(validatedAtOf(status)).toBe("2026-12-14T02:37:49.475Z");
  });
  it("says null (unknown) for a missing entry, a bad date or a wrong shape", () => {
    expect(validatedAtOf({ centralBackup: { apps: {} } })).toBeNull();
    expect(validatedAtOf({ centralBackup: { apps: { "10bonds": { validatedAt: "not a date" } } } })).toBeNull();
    expect(validatedAtOf(null)).toBeNull();
  });
  it("is null, never an error, when the status page is down or unreadable", async () => {
    expect(await centralBackupValidatedAt(reply(status))).toBe("2026-12-14T02:37:49.475Z");
    expect(await centralBackupValidatedAt(reply(status, false))).toBeNull();
    expect(await centralBackupValidatedAt((async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBeNull();
  });
});
