import { beforeEach, describe, expect, it, vi } from "vitest";

// Route-level proof of the account-wide sign-in lock (reviewers' request, 31 Dec 2026):
//  - a CORRECT password on a locked account still gets 429 and never a session;
//  - the lock is checked BEFORE the password is verified (the password is only "burned" for equal timing);
//  - a wrong password on a locked account is not counted again; a wrong password on an open account is.
const calls: string[] = [];
let locked = false;
let lockCheckFails = false;
const user = { id: 42, email: "locked@test.local", isAdmin: false, twoFactorOn: false, plan: "free", passwordHash: "good" };

vi.mock("@/lib/accounts", () => ({
  accountsConfigured: () => true,
  findUserByLogin: async (login: string) => (login.startsWith("nobody") ? null : user),
  touchLogin: async () => { calls.push("touchLogin"); },
}));
vi.mock("@/lib/password", () => ({
  verifyPassword: async (pw: string, hash: string) => { calls.push("verifyPassword"); return hash === "good" && pw === "right-password"; },
  burnPasswordCheck: async () => { calls.push("burnPasswordCheck"); return false; },
}));
vi.mock("@/lib/loginLockout", () => ({
  isLocked: async () => { calls.push("isLocked"); if (lockCheckFails) return false; return locked; },
  recordFailure: async () => { calls.push("recordFailure"); },
  clearFailures: async () => { calls.push("clearFailures"); },
}));
import { POST } from "@/app/api/auth/login/route";

let n = 0;
const login = (password: unknown, email = "locked@test.local") => POST(new Request("http://x/api/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json", "fly-client-ip": `203.0.113.${++n % 250}` },
  body: JSON.stringify({ email, password }),
}));

beforeEach(() => { calls.length = 0; locked = false; lockCheckFails = false; });

describe("sign-in lock at the route", () => {
  it("a correct password on a locked account still gets 429, no session, no unlock", async () => {
    locked = true;
    const res = await login("right-password");
    expect(res.status).toBe(429);
    expect(res.headers.get("set-cookie") ?? "").not.toContain("tb_session");
    expect(await res.json()).toEqual({ error: "Too many attempts. Please try again later." });
    expect(calls).not.toContain("touchLogin");
    expect(calls).not.toContain("clearFailures");
    expect(calls).not.toContain("recordFailure");
  });

  it("the lock check runs before the password check; the real password is never verified on a locked account", async () => {
    locked = true;
    await login("right-password");
    expect(calls).toEqual(["isLocked", "burnPasswordCheck"]);
    expect(calls).not.toContain("verifyPassword");
  });

  it("an open account with the correct password signs in and clears its failures (lock checked first)", async () => {
    const res = await login("right-password");
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie") ?? "").toContain("tb_session");
    expect(calls).toEqual(["isLocked", "verifyPassword", "clearFailures", "touchLogin"]);
  });

  it("a wrong password on an open account is 401 and is counted once", async () => {
    const res = await login("wrong");
    expect(res.status).toBe(401);
    expect(calls).toEqual(["isLocked", "verifyPassword", "recordFailure"]);
  });

  it("a wrong password on a locked account is 429 and is not counted (the window is not extended)", async () => {
    locked = true;
    const res = await login("wrong");
    expect(res.status).toBe(429);
    expect(calls).not.toContain("recordFailure");
  });

  it("an unknown account is 401 with the same words as a wrong password, and never touches the account lock", async () => {
    const res = await login("whatever", `nobody-${Date.now()}@test.local`);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Email, username or password is not correct.");
    expect(calls).not.toContain("isLocked");
    expect(calls).not.toContain("recordFailure");
  });

  it("when the lock check cannot reach the database it answers 'not locked' and a correct password still signs in", async () => {
    lockCheckFails = true;
    expect((await login("right-password")).status).toBe(200);
  });

  it("bad input (no body, wrong types) is 401 JSON, never a 500", async () => {
    for (const body of [undefined, "{not json", "[]", JSON.stringify({ email: 5, password: {} }), JSON.stringify({ email: "a@b.c" })]) {
      const res = await POST(new Request("http://x/api/auth/login", { method: "POST", headers: { "fly-client-ip": `198.51.100.${++n % 250}` }, body }));
      expect(res.status).toBe(401);
      expect(res.headers.get("content-type")).toContain("application/json");
    }
  });

  it("the per-address limit answers 429 after 10 wrong passwords from one address for one e-mail", async () => {
    const email = `limit-${Date.now()}@test.local`;
    const post = () => POST(new Request("http://x/api/auth/login", { method: "POST", headers: { "fly-client-ip": "192.0.2.77" }, body: JSON.stringify({ email, password: "wrong" }) }));
    for (let i = 0; i < 10; i++) expect((await post()).status).toBe(401);
    expect((await post()).status).toBe(429);
  });
});
