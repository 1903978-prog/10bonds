import { beforeEach, describe, expect, it, vi } from "vitest";

// W18 (31 Dec 2026): routes that act on a signed-in account, or on a machine secret, must refuse a caller with no sign-in / no token, for every
// method they expose, without data, stack trace or internal detail. No database is configured, so reaching data code without passing the check fails.
vi.mock("@/lib/currentUser", () => ({ currentUser: async () => null, AS_USER_COOKIE: "tb_as_user" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set() {}, delete() {} }), headers: async () => new Headers() }));

const ROUTES = [
  "account/blacklist", "account/delete", "account/erase", "account/export", "account/newsletter", "account/stats-bonus",
  "billing/cancel", "billing/change", "billing/checkout", "billing/portal", "pro/replace", "pro/request", "codes/redeem", "auth/2fa",
];
// Machine-to-machine routes: a missing or wrong token must be refused.
const MACHINE = ["credit-worker/claim", "credit-worker/complete", "credit-worker/fail", "credit-worker/heartbeat", "credit-worker/kb", "seo/daily", "seo/weekly", "newsletter/weekly", "secval/db-health"];
const STACK = /\bat [\w$.<>\[\] ]+ \(.*:\d+:\d+\)|node_modules|\/home\/|TypeError:|ReferenceError:|PostgresError|postgres(ql)?:\/\//;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {});
  for (const k of ["DATABASE_URL", "ACCOUNTS_DATABASE_URL", "WORKER_TOKEN", "CRON_SECRET", "SEO_CRON_TOKEN", "STRIPE_SECRET_KEY"]) delete process.env[k];
});

async function probe(list: string[], extraHeaders: Record<string, string> = {}) {
  const out: { tag: string; status: number; text: string; ct: string }[] = [];
  for (const r of list) {
    const mod = await import("../app/api/" + r + "/route.ts");
    for (const m of METHODS) {
      if (typeof mod[m] !== "function") continue;
      const body = m === "GET" ? undefined : JSON.stringify({ id: 1, email: "x@example.com" });
      const res: Response = await mod[m](new Request(`https://10bonds.com/api/${r}`, { method: m, body, headers: { "content-type": "application/json", ...extraHeaders } }), { params: Promise.resolve({}) });
      out.push({ tag: `${m} /api/${r}`, status: res.status, text: await res.text(), ct: res.headers.get("content-type") ?? "" });
    }
  }
  return out;
}

describe("account and billing routes refuse a visitor with no sign-in", () => {
  it("every method answers 401/403/404 (or 400/405 for bad input) with a short JSON body and no internal detail", async () => {
    const res = await probe(ROUTES);
    expect(res.length).toBeGreaterThan(15);
    const bad = res.filter((x) => ![400, 401, 403, 404, 405, 410, 503].includes(x.status) || STACK.test(x.text) || x.text.length > 400 || (x.text && !/json/.test(x.ct)));
    expect(bad.map((x) => `${x.tag} -> ${x.status} ${x.text.slice(0, 80)}`)).toEqual([]);
  });
  it("the data-returning ones (export, stats-bonus, blacklist GET) give no account data", async () => {
    for (const x of (await probe(["account/export", "account/stats-bonus", "account/blacklist"])).filter((y) => y.tag.startsWith("GET"))) {
      expect(x.status, x.tag).toBeGreaterThanOrEqual(400); expect(x.text, x.tag).not.toMatch(/email|portfolio|@/);
    }
  });
});

describe("machine routes refuse a call with no token and with a wrong token", () => {
  for (const [label, headers] of [["no token", {}], ["a wrong token", { authorization: "Bearer not-the-token", "x-worker-token": "not-the-token" }]] as const) {
    it(label, async () => {
      const res = await probe(MACHINE, headers as Record<string, string>);
      expect(res.length).toBeGreaterThan(8);
      const bad = res.filter((x) => x.status < 400 || x.status === 500 || STACK.test(x.text) || x.text.length > 400);
      expect(bad.map((x) => `${x.tag} -> ${x.status} ${x.text.slice(0, 80)}`)).toEqual([]);
    });
  }
});
