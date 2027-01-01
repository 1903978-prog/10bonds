import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isConnectionError, isRead, retrying, retryOnConnection } from "./dbRetry";
import { metered, readSummary, resetReadMeterForTests } from "./readMeter";

const NO_WAIT = [0, 0];
const reset = () => Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });

/** A fake client: the queued errors are thrown in order, then every call succeeds. Queries run only when awaited. */
function fake(errors: unknown[] = []) {
  const runs: string[] = [];
  const next = (text: string) => { runs.push(text); const e = errors.shift(); return e ? Promise.reject(e) : Promise.resolve([{ ok: 1 }]); };
  const query = (strings: readonly string[], args: unknown[]) => {
    let p: Promise<unknown> | null = null;
    return { strings, args, then: (a?: (v: unknown) => unknown, b?: (e: unknown) => unknown) => (p ??= next(strings.join("?"))).then(a, b) };
  };
  const sql = Object.assign((strings: TemplateStringsArray, ...args: unknown[]) => query(strings, args), {
    unsafe: (text: string) => query([text], []),
    begin: async (fn: (tx: unknown) => unknown) => { await next("begin"); const r = await fn(sql); await next("commit"); return r; },
  });
  return { sql, runs };
}

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => log.mockRestore());

describe("connection errors", () => {
  it("knows them from SQL errors", () => {
    for (const code of ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "57P01"]) expect(isConnectionError({ code })).toBe(true);
    for (const message of ["terminating connection due to administrator command", "The endpoint is disabled", "compute is starting"]) expect(isConnectionError(new Error(message))).toBe(true);
    for (const e of [{ code: "23505", message: "duplicate key" }, { code: "42601", message: "syntax error" }, { code: "CONNECTION_ENDED" }, null]) expect(isConnectionError(e)).toBe(false);
  });
  it("counts only plain reads as repeatable", () => {
    expect(isRead(["select updated_at from app.users where id = ", ""], [1])).toBe(true);
    expect(isRead(["\n  with a as (select 1) select * from a"])).toBe(true);
    for (const s of ["insert into t values (1)", "update t set a = 1", "with d as (delete from t returning *) select * from d", "select pg_try_advisory_lock(1)", "select nextval('s')", "select * from t for update", "begin"]) expect(isRead([s])).toBe(false);
    expect(isRead(["with x as (", ") select 1"], [{ strings: ["delete from t"], args: [] }])).toBe(false);
  });
});

describe("retrying client", () => {
  it("runs a read again after one connection error and logs one line", async () => {
    const { sql, runs } = fake([reset()]);
    await expect(retrying(sql, "t", NO_WAIT)`select ${1}`).resolves.toEqual([{ ok: 1 }]);
    expect(runs).toHaveLength(2);
    expect(log).toHaveBeenCalledTimes(1);
  });
  it("stops after two retries", async () => {
    const { sql, runs } = fake([reset(), reset(), reset()]);
    await expect(retrying(sql, "t", NO_WAIT).unsafe("select 1")).rejects.toMatchObject({ code: "ECONNRESET" });
    expect(runs).toHaveLength(3);
  });
  it("does not retry SQL errors", async () => {
    const { sql, runs } = fake([Object.assign(new Error("syntax error"), { code: "42601" })]);
    await expect(retrying(sql, "t", NO_WAIT)`select 1`).rejects.toMatchObject({ code: "42601" });
    expect(runs).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();
  });
  it("does not re-send a write", async () => {
    const { sql, runs } = fake([reset()]);
    await expect(retrying(sql, "t", NO_WAIT)`insert into t values (1)`).rejects.toMatchObject({ code: "ECONNRESET" });
    expect(runs).toHaveLength(1);
  });
  it("starts a transaction again when BEGIN failed, never after the callback ran", async () => {
    const before = fake([reset()]);
    const body = vi.fn(async () => 7);
    await expect(retrying(before.sql, "t", NO_WAIT).begin(body)).resolves.toBe(7);
    expect(body).toHaveBeenCalledTimes(1);
    const after = fake([null, reset()]); // BEGIN works, COMMIT is lost
    await expect(retrying(after.sql, "t", NO_WAIT).begin(body)).rejects.toMatchObject({ code: "ECONNRESET" });
    expect(after.runs).toEqual(["begin", "commit"]);
  });
  it("works under the read meter, which counts the read once", async () => {
    resetReadMeterForTests();
    const { sql, runs } = fake([reset()]);
    await metered(retrying(sql, "t", NO_WAIT), "t")`select 1`;
    expect(runs).toHaveLength(2);
    expect(readSummary()[0].calls).toBe(1);
  });
  it("repeats work the caller says is repeatable", async () => {
    let n = 0;
    await expect(retryOnConnection(async () => { if (!n++) throw reset(); return "up"; }, "setup", NO_WAIT)).resolves.toBe("up");
  });
});
