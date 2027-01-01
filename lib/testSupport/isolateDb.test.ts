import { afterEach, describe, expect, it, vi } from "vitest";
import { assertSafeTestServer } from "./safeTestServer";

// The test-database helper creates and drops databases, so it must refuse a real server before it connects to anything.
afterEach(() => { vi.resetModules(); vi.unstubAllEnvs(); vi.doUnmock("postgres"); });

describe("assertSafeTestServer", () => {
  it("accepts this machine and the CI service names", () => {
    for (const u of ["postgres://postgres@localhost:5433/x", "postgres://u:p@127.0.0.1:5432/x", "postgres://u@[::1]:5432/x", "postgres://postgres:ci@postgres:5432/postgres", "postgres://u@db/x"])
      expect(() => assertSafeTestServer(u, {})).not.toThrow();
  });
  it("refuses a Neon-style or any other remote host, and an unreadable address", () => {
    for (const u of ["postgres://u:p@ep-cool-123.eu-central-1.aws.neon.tech/neondb?sslmode=require", "postgres://u@ep-x-pooler.neon.tech/x", "postgres://u@10.0.0.5/x", "postgres://u@localhost.evil.com/x", "not a url", ""])
      expect(() => assertSafeTestServer(u, {})).toThrow(/Refusing/);
  });
  it("a remote host passes only with the explicit opt-in", () => {
    expect(() => assertSafeTestServer("postgres://u@ep.neon.tech/x", { TEST_DB_ALLOW_REMOTE: "1" })).not.toThrow();
    expect(() => assertSafeTestServer("postgres://u@ep.neon.tech/x", { TEST_DB_ALLOW_REMOTE: "yes" })).toThrow();
  });
});

describe("the setup file with a remote address", () => {
  it("throws and executes nothing: no connection is opened", async () => {
    const connect = vi.fn();
    vi.doMock("postgres", () => ({ default: (...a: unknown[]) => { connect(...a); throw new Error("must not connect"); } }));
    vi.stubEnv("TEST_DB_SERVER_URL", "");
    vi.stubEnv("TEST_ACCOUNTS_DATABASE_URL", "postgres://u:p@ep-cool-123.eu-central-1.aws.neon.tech/neondb");
    vi.stubEnv("TEST_DB_ALLOW_REMOTE", "");
    await expect(import("./isolateDb")).rejects.toThrow(/Refusing/);
    expect(connect).not.toHaveBeenCalled();
  });
});
