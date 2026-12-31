import { describe, expect, it, vi } from "vitest";
import { globSync } from "node:fs";

// Every route handler, called with no sign-in and with bad input (broken JSON, empty body, an array, odd query text), must answer with a clean
// response: it must not throw, never answer 500, never put a stack trace in the body, and api routes answer in JSON. A 503 is allowed only where
// the route says "not configured / not available" on purpose (list below). Runs against an empty test database (lib/testSupport/isolateDb.ts).
// It calls routes that can send e-mail or talk to Stripe, so the test BLANKS every outside-service key before it starts (and restores them after).
// Still, do not run it on a machine whose environment holds real production keys more than needed.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set() {}, delete() {} }),
  headers: async () => new Headers(),
}));
const url = process.env.TEST_ACCOUNTS_DATABASE_URL;
const ALLOWED_503 = [
  "app/api/billing/", "app/api/stripe/webhook/route.ts",                    // paid plans / Stripe not configured in tests
  "app/api/credit-worker/status/route.ts", "app/api/health/accounts/route.ts", // honest "not ready" answers
  "app/bonds/sitemap.xml/route.ts",                                          // no bond data in the test database
];
// Routes a person opens from an e-mail link answer with a small web page, on purpose.
const HTML_BY_DESIGN = ["app/api/newsletter/unsubscribe/route.ts"];
const STACK = /\bat [\w$.<>\[\] ]+ \(.*:\d+:\d+\)|node_modules|\/home\/|TypeError:|ReferenceError:|PostgresError/;

const SERVICE_KEYS = ["RESEND_API_KEY", "EMAIL_FROM", "STRIPE_SECRET_KEY", "STRIPE_API_BASE", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "BING_WEBMASTER_API_KEY", "PAGESPEED_API_KEY", "GOOGLE_SERVICE_ACCOUNT_JSON", "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET", "X_API_KEY", "X_API_SECRET", "X_ACCESS_TOKEN", "X_ACCESS_TOKEN_SECRET", "INDEXNOW_KEY", "WORKER_TOKEN", "DATABASE_URL"];

describe.skipIf(!url)("every route answers cleanly to bad input", () => {
  it("no throw, no 500, no stack trace, JSON for api routes", async () => {
    const saved = Object.fromEntries(SERVICE_KEYS.map((k) => [k, process.env[k]]));
    for (const k of SERVICE_KEYS) delete process.env[k];
    try {
      await run();
    } finally {
      for (const k of SERVICE_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    }
  }, 240_000);
});

async function run() {
  {
    const { default: postgres } = await import("postgres");
    const admin = postgres(url!, { onnotice: () => {} });
    await admin`create schema if not exists app`;
    await admin.end();
    process.env.ACCOUNTS_DATABASE_URL = url;
    const files = globSync("app/**/route.ts").sort();
    expect(files.length).toBeGreaterThan(100);
    const problems: string[] = [];
    for (const f of files) {
      const mod = await import("../" + f);
      for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        if (typeof mod[m] !== "function") continue;
        const bodies: [string, BodyInit | undefined][] = m === "GET" ? [["none", undefined]] : [["broken json", "{not json"], ["empty", undefined], ["array", "[1,2]"], ["wrong types", JSON.stringify({ email: 5, password: {}, isin: [], code: 1e999 })]];
        for (const [label, body] of bodies) {
          const tag = `${m} ${f} [${label}]`;
          try {
            const res: Response = await mod[m](new Request("http://localhost/x?n=abc&isin=%00&q=%27%22", { method: m, body, headers: { "content-type": "application/json" } }), { params: Promise.resolve({ n: "zz", id: "zz" }) });
            const text = await res.clone().text();
            const ct = res.headers.get("content-type") ?? "";
            if (res.status === 500 || res.status > 503 || (res.status === 503 && !ALLOWED_503.some((a) => f.startsWith(a) || f === a))) problems.push(`${tag}: status ${res.status}`);
            if (STACK.test(text)) problems.push(`${tag}: stack trace or internal detail in the body`);
            if (f.startsWith("app/api/") && !HTML_BY_DESIGN.includes(f) && res.status >= 400 && text && !/json/.test(ct)) problems.push(`${tag}: ${res.status} is not JSON (${ct})`);
          } catch (e) {
            problems.push(`${tag}: threw ${(e as Error).message.slice(0, 80)}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  }
}
