import { afterEach, describe, expect, it, vi } from "vitest";
import { currentLevel, formatLine, safeFields, scrubText } from "@/lib/logger";
import { apiError, requestIdFrom } from "@/lib/apiError";
import { noteSlow, slowThresholdMs } from "@/lib/readMeter";

afterEach(() => vi.restoreAllMocks());

describe("logger", () => {
  it("defaults to info and ignores unknown levels", () => {
    expect(currentLevel({})).toBe("info");
    expect(currentLevel({ LOG_LEVEL: "loud" })).toBe("info");
    expect(currentLevel({ LOG_LEVEL: "WARN" })).toBe("warn");
  });
  it("respects the level threshold", () => {
    expect(formatLine("debug", "x", {}, new Date(0), {})).toBeNull();
    expect(formatLine("warn", "x", {}, new Date(0), { LOG_LEVEL: "error" })).toBeNull();
    const line = JSON.parse(formatLine("info", "boot", { a: 1 }, new Date(0), {})!);
    expect(line).toMatchObject({ t: "1970-01-01T00:00:00.000Z", level: "info", event: "boot", a: 1 });
  });
  it("never prints secrets", () => {
    const out = JSON.stringify(safeFields({ password: "p1", apiKey: "k1", nested: { Authorization: "Bearer z" }, url: "postgres://u:hunter2@db.host/x", err: new Error("fail postgres://a:b@h/d") }));
    for (const bad of ["p1", "k1", "Bearer z", "hunter2", "a:b@"]) expect(out).not.toContain(bad);
    expect(scrubText("see https://user:pw@example.com/p")).toBe("see https://***@example.com/p");
  });
  it("drops stack traces from errors", () => {
    expect(JSON.stringify(safeFields(new Error("boom")))).not.toContain("at ");
  });
});

describe("apiError envelope", () => {
  it("answers { error, requestId } with no cause, stack or SQL", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = apiError("Could not save.", 500, { req: new Request("https://x.test/api/a"), cause: new Error("relation \"secret_table\" does not exist") });
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(Object.keys(body).sort()).toEqual(["error", "requestId"]);
    expect(JSON.stringify(body)).not.toContain("secret_table");
    expect(res.headers.get("x-request-id")).toBe(body.requestId);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("logs 4xx as warn and keeps the request id in the log", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = apiError("Bad request", 400, { req: new Request("https://x.test/api/a", { method: "POST" }) });
    expect(res.status).toBe(400);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain("\"path\":\"/api/a\"");
  });
  it("accepts a safe incoming x-request-id, rejects an unsafe one", () => {
    const mk = (v: string) => new Request("https://x.test/", { headers: { "x-request-id": v } });
    expect(requestIdFrom(mk("abc12345-req"))).toBe("abc12345-req");
    expect(requestIdFrom(mk("bad id <script>"))).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("slow query warning", () => {
  it("is off by default and for junk values", () => {
    for (const v of [undefined, "", "0", "abc", "-5"]) expect(slowThresholdMs({ SLOW_QUERY_MS: v })).toBe(0);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(noteSlow("bonds", "SELECT 1", 99999, {})).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
  it("warns once at or above the threshold, label only", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const env = { SLOW_QUERY_MS: "500" };
    expect(noteSlow("bonds", "SELECT a FROM t WHERE id=$", 499, env)).toBe(false);
    expect(noteSlow("bonds", "SELECT a FROM t WHERE id=$", 500, env)).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain("slow_query");
  });
});
