import { beforeEach, describe, expect, it, vi } from "vitest";
import { globSync } from "node:fs";

// W18 (31 Dec 2026): every /api/admin/** route must refuse anyone who is not a signed-in admin, for every HTTP method it exposes, and must never
// return data, a stack trace or an internal detail when it refuses. No database is configured here, so a route that reached its data code
// without passing the admin check would throw or answer 500, and this test would fail.
const state = vi.hoisted(() => ({ user: null as null | { id: number; email: string; isAdmin: boolean } }));
vi.mock("@/lib/currentUser", () => ({ currentUser: async () => state.user, AS_USER_COOKIE: "tb_as_user" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set() {}, delete() {} }),
  headers: async () => new Headers(),
}));

const STACK = /\bat [\w$.<>\[\] ]+ \(.*:\d+:\d+\)|node_modules|\/home\/|TypeError:|ReferenceError:|PostgresError|postgres(ql)?:\/\//;
// Routes that are called by a machine and prove themselves another way (signed message), not by a browser session: they must still refuse an unsigned call.
const SIGNED = new Set(["app/api/admin/live-check-alert/route.ts"]);
const REFUSAL = new Set([401, 403, 404]);
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const files = globSync("app/api/admin/**/route.ts").sort();

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  for (const k of ["DATABASE_URL", "ACCOUNTS_DATABASE_URL", "ADMIN_EMAILS"]) delete process.env[k];
});

describe("admin routes refuse everyone who is not a signed-in admin", () => {
  it("finds the admin routes (guards against a broken glob)", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  const visitors: [string, null | { id: number; email: string; isAdmin: boolean }][] = [
    ["no sign-in", null],
    ["an ordinary signed-in customer", { id: 7, email: "customer@example.com", isAdmin: false }],
  ];
  for (const [who, user] of visitors) {
    it(`${who}: 401/403/404 and no data on every method of every admin route`, async () => {
      state.user = user;
      const problems: string[] = [];
      let calls = 0;
      for (const f of files) {
        const mod = await import("../" + f);
        for (const m of METHODS) {
          if (typeof mod[m] !== "function") continue;
          calls++;
          const tag = `${m} ${f}`;
          let res: Response;
          try {
            const body = m === "GET" ? undefined : JSON.stringify({ email: "x@example.com", id: 1 });
            res = await mod[m](new Request("https://10bonds.com/api/x?isin=DE0001102580", { method: m, body, headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: "1" }) });
          } catch (e) { problems.push(`${tag}: threw ${(e as Error).message}`); continue; }
          const text = await res.clone().text();
          const okStatus = REFUSAL.has(res.status) || (SIGNED.has(f) && res.status >= 400 && res.status < 500);
          if (!okStatus) problems.push(`${tag}: answered ${res.status} to ${who}`);
          if (STACK.test(text)) problems.push(`${tag}: stack or internal detail in the refusal body`);
          if (text.length > 400) problems.push(`${tag}: refusal body is ${text.length} bytes (data leak?)`);
          if (res.status >= 300 && res.status < 400) problems.push(`${tag}: redirect`);
        }
      }
      expect(calls).toBeGreaterThan(50);
      expect(problems).toEqual([]);
    }, 120_000);
  }
});
