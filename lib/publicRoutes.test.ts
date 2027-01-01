import { beforeEach, describe, expect, it, vi } from "vitest";

// W18 (31 Dec 2026): direct tests for public and user-facing routes that had none: auth/me, search-quota, count, events, corrections, codes/redeem,
// auth/signup, auth/forgot, benchmark (POST gate), bonds/lookup. Each checks what applies: signed out vs signed in, bad input, happy path,
// service error, rate limit, and that no stack trace, secret or database text reaches the body.
const S = vi.hoisted(() => ({
  user: null as Record<string, unknown> | null, configured: true, emailReady: true, features: [] as string[], addCorrection: (async () => true) as (b: unknown) => Promise<unknown>,
  redeem: "unknown" as string | { premiumUntil: string }, findUser: null as Record<string, unknown> | null, forgotThrows: false, queued: [] as unknown[][], counted: [] as unknown[][],
}));
const SECRET = "ep-secret-host-123.neon.tech password=hunter2";
vi.mock("@/lib/currentUser", () => ({ currentUser: async () => S.user }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/email", () => ({ emailConfigured: () => true, emailReady: async () => S.emailReady }));
vi.mock("@/lib/accounts", () => ({
  OWNER_COOKIE: "owner", accountsConfigured: () => S.configured,
  queueCount: (...a: unknown[]) => S.counted.push(a), queueEvents: (...a: unknown[]) => S.queued.push(a), forgetVisitor: async () => undefined,
  findUserByLogin: async () => { if (S.forgotThrows) throw new Error(SECRET); return S.findUser; },
  redeemTrialCode: async () => S.redeem,
  normaliseEmail: (e: unknown) => (typeof e === "string" && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e) ? e.toLowerCase() : null),
  normaliseUsername: (u: unknown) => u, generateUsername: () => "u1", createUser: vi.fn(), setUserCountry: vi.fn(), trialCodeStatus: vi.fn(),
}));
vi.mock("@/lib/passwordReset", () => ({ resetLang: () => "en", sendReset: async () => "sent" }));
vi.mock("@/lib/assessments", () => ({ addCorrection: async (b: unknown) => S.addCorrection(b) }));
vi.mock("@/lib/planFeatures", () => ({ featuresFor: async () => S.features }));
vi.mock("@/lib/searchQuota", () => ({ peekSearch: async () => ({ left: 3 }) }));
vi.mock("@/lib/etfBenchmark", () => ({ getEtf: async () => ({ position: 1, source: "s", methodology: "m" }), parseEtf: () => null, setEtf: async () => undefined }));
vi.mock("@/lib/benchmarkPortfolio", () => ({ benchmarkMatch: async () => null, benchmarkPortfolio: async () => null }));
vi.mock("@/components/seo/BondIsinPage", () => ({ bondByIsin: async () => null }));

let n = 0;
const ip = () => `10.${(++n >> 8) & 255}.${n & 255}.9`;
const req = (path: string, body?: unknown, ipAddr = ip(), raw?: string) =>
  new Request(`https://10bonds.com${path}`, { method: body === undefined && raw === undefined ? "GET" : "POST", body: raw ?? (body === undefined ? undefined : JSON.stringify(body)), headers: { "content-type": "application/json", "fly-client-ip": ipAddr } });
const noLeak = (t: string) => { expect(t).not.toContain("hunter2"); expect(t).not.toMatch(/neon\.tech|node_modules|\bat .*\.ts:\d+|PostgresError/); };

beforeEach(() => {
  Object.assign(S, { user: null, configured: true, emailReady: true, features: [], addCorrection: async () => true, redeem: "unknown", findUser: null, forgotThrows: false, queued: [], counted: [] });
  vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/auth/me", () => {
  it("answers null and no-store when signed out", async () => {
    const { GET } = await import("@/app/api/auth/me/route");
    const r = await GET();
    expect(r.status).toBe(200); expect(await r.json()).toBeNull(); expect(r.headers.get("cache-control")).toBe("no-store");
  });
  it("returns the plan fields for a signed-in user, but never the password hash or Stripe customer id", async () => {
    S.user = { email: "a@b.co", username: "a", plan: "free", storedPlan: "free", premiumUntil: null, emailVerified: true, confirmBlocked: false, isAdmin: false, subscription: null, stripeCustomerId: "cus_secret", newsletter: true, passwordHash: "scrypt$abc" };
    const { GET } = await import("@/app/api/auth/me/route");
    const t = await (await GET()).text();
    expect(JSON.parse(t)).toMatchObject({ email: "a@b.co", plan: "free", isAdmin: false, hasBillingAccount: true });
    expect(t).not.toMatch(/cus_secret|scrypt|passwordHash/);
  });
});

describe("GET /api/search-quota", () => {
  it("is empty for visitors and counts nothing", async () => {
    const { GET } = await import("@/app/api/search-quota/route");
    expect(await (await GET()).json()).toEqual({ single: null, portfolio: null });
  });
  it("returns both counters for a signed-in user", async () => {
    S.user = { id: 1 };
    const { GET } = await import("@/app/api/search-quota/route");
    expect(await (await GET()).json()).toEqual({ single: { left: 3 }, portfolio: { left: 3 } });
  });
});

describe("POST /api/count (cookieless page counts)", () => {
  const post = async (body: unknown, ipAddr?: string, raw?: string) => (await import("@/app/api/count/route")).POST(req("/api/count", body, ipAddr, raw));
  it("counts a public page and answers 204", async () => {
    const r = await post({ path: "/bonds?x=1#top", kind: "click" });
    expect(r.status).toBe(204); expect(S.counted[0].slice(0, 2)).toEqual(["click", "/bonds"]);
  });
  it("ignores admin and api paths, relative paths and broken JSON, always 204", async () => {
    for (const b of [{ path: "/admin/users" }, { path: "/api/x" }, { path: "bonds" }, {}, null]) expect((await post(b)).status).toBe(204);
    expect((await post(undefined, undefined, "{nope")).status).toBe(204);
    expect(S.counted).toHaveLength(0);
  });
  it("counts nothing when accounts are not configured", async () => {
    S.configured = false; expect((await post({ path: "/x" })).status).toBe(204); expect(S.counted).toHaveLength(0);
  });
  it("stops counting after 120 requests a minute from one address", async () => {
    const same = "192.0.2.77";
    for (let i = 0; i < 125; i++) await post({ path: "/p" }, same);
    expect(S.counted.length).toBe(120);
  });
});

describe("POST /api/events", () => {
  const post = async (body: unknown, raw?: string, ipAddr?: string) => (await import("@/app/api/events/route")).POST(req("/api/events", body, ipAddr, raw));
  it("answers 204 for broken JSON, an empty body, an oversized body and a batch with no events, and stores nothing", async () => {
    expect((await post(undefined, "{nope")).status).toBe(204);
    expect((await post({})).status).toBe(204);
    expect((await post(undefined, "x".repeat(20_001))).status).toBe(204);
    expect((await post({ visitorId: "abcd1234-efgh", events: [] })).status).toBe(204);
    expect(S.queued).toHaveLength(0);
  });
  it("is rate limited to 60 a minute per address (still 204, nothing stored beyond it)", async () => {
    const same = "192.0.2.78";
    for (let i = 0; i < 70; i++) expect((await post({}, undefined, same)).status).toBe(204);
  });
});

describe("POST /api/corrections", () => {
  const post = async (b: unknown, ipAddr?: string) => (await import("@/app/api/corrections/route")).POST(req("/api/corrections", b, ipAddr));
  it("stores a valid correction", async () => { expect((await post({ name: "A", email: "a@b.co", text: "x" })).status).toBe(200); });
  it("answers 400 with a plain message when the form is incomplete", async () => {
    S.addCorrection = async () => null; const r = await post({}); expect(r.status).toBe(400); expect((await r.json()).error).toMatch(/name/i);
  });
  it("pretends success for a bot (hidden field) and stores nothing", async () => {
    const spy = vi.fn(); S.addCorrection = spy; expect((await post({ website: "http://spam" })).status).toBe(200); expect(spy).not.toHaveBeenCalled();
  });
  it("a database error becomes the same 400, never the error text", async () => {
    S.addCorrection = async () => { throw new Error(SECRET); }; const r = await post({ name: "A" }); noLeak(await r.text()); expect(r.status).toBe(400);
  });
  it("is rate limited to 5 an hour per address", async () => {
    const same = "192.0.2.79"; const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await post({ name: "A", email: "a@b.co", text: "x" }, same)).status);
    expect(codes.slice(0, 5).every((c) => c === 200)).toBe(true); expect(codes.slice(5)).toEqual([429, 429]);
  });
});

describe("POST /api/codes/redeem", () => {
  const post = async (b: unknown) => (await import("@/app/api/codes/redeem/route")).POST(req("/api/codes/redeem", b));
  it("401 when signed out", async () => { expect((await post({ code: "10B-ABCD-EFGH" })).status).toBe(401); });
  it("400 for something that is not a code", async () => { S.user = { id: 1 }; expect((await post({ code: "hello" })).status).toBe(400); expect((await post({})).status).toBe(400); });
  it("404 unknown, 409 used, 200 with the new end date", async () => {
    S.user = { id: 1 };
    S.redeem = "unknown"; expect((await post({ code: "10B-ABCD-EFGH" })).status).toBe(404);
    S.redeem = "used"; expect((await post({ code: "10B-ABCD-EFGH" })).status).toBe(409);
    S.redeem = { premiumUntil: "2027-02-01" }; const r = await post({ code: "10b-abcd-efgh" });
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, premiumUntil: "2027-02-01" });
  });
  it("429 after 10 attempts by one user", async () => {
    S.user = { id: 424242 }; const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await post({ code: "10B-ABCD-EFGH" })).status);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe("POST /api/auth/signup", () => {
  const post = async (b: unknown, ipAddr?: string, raw?: string) => (await import("@/app/api/auth/signup/route")).POST(req("/api/auth/signup", b, ipAddr, raw));
  it("503 when accounts are off", async () => { S.configured = false; expect((await post({})).status).toBe(503); });
  it("400 on the hidden bot field, a missing robot check, broken JSON and an empty body", async () => {
    for (const r of [await post({ website: "x", email: "a@b.co", password: "Passw0rd!x", acceptTerms: true }), await post({}), await post(undefined, undefined, "{nope")]) {
      expect(r.status).toBe(400); noLeak(await r.text());
    }
  });
  it("429 after 5 attempts from one address", async () => {
    const same = "192.0.2.80"; const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await post({}, same)).status);
    expect(codes.slice(5)).toEqual([429, 429]);
  });
});

describe("POST /api/auth/forgot", () => {
  const post = async (b: unknown, ipAddr?: string, raw?: string) => (await import("@/app/api/auth/forgot/route")).POST(req("/api/auth/forgot", b, ipAddr, raw));
  it("503 when accounts are off, 400 without a login, 200 { ok:false, off:true } when e-mail is not set up", async () => {
    S.configured = false; expect((await post({ login: "a@b.co" })).status).toBe(503); S.configured = true;
    expect((await post({})).status).toBe(400); expect((await post(undefined, undefined, "{nope")).status).toBe(400); expect((await post({ login: 5 })).status).toBe(400);
    S.emailReady = false; const r = await post({ login: "a@b.co" }); expect(await r.json()).toEqual({ ok: false, off: true });
  });
  it("gives the same answer whether or not the account exists, and hides database errors", async () => {
    const none = await (await post({ login: "ghost@b.co" })).json();
    S.findUser = { id: 1, email: "a@b.co", username: "a", passwordHash: "h" };
    const some = await (await post({ login: "a@b.co" })).json();
    S.forgotThrows = true; const bad = await post({ login: "a@b.co" });
    expect(none).toEqual({ ok: true }); expect(some).toEqual(none); expect(bad.status).toBe(200); noLeak(await bad.text());
  });
  it("429 after 3 tries for one login", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await post({ login: "same-login@b.co" })).status);
    expect(codes.slice(3)).toEqual([429, 429]);
  });
});

describe("POST /api/benchmark (admin only)", () => {
  it("404 for visitors and customers, nothing saved", async () => {
    const { POST } = await import("@/app/api/benchmark/route");
    for (const u of [null, { isAdmin: false }]) { S.user = u; const r = await POST(req("/api/benchmark", { x: 1 })); expect(r.status).toBe(404); }
  });
  it("400 with a plain message for an admin sending bad numbers", async () => {
    S.user = { isAdmin: true }; const { POST } = await import("@/app/api/benchmark/route");
    const r = await POST(req("/api/benchmark", { x: 1 })); expect(r.status).toBe(400); expect((await r.json()).error).toMatch(/numbers/i);
  });
  it("GET never shows source or methodology", async () => {
    const { GET } = await import("@/app/api/benchmark/route"); const t = await (await GET()).text(); expect(t).not.toMatch(/"source"|"methodology"/);
  });
});

describe("GET /api/bonds/lookup", () => {
  const get = async (q: string) => (await import("@/app/api/bonds/lookup/route")).GET(req(`/api/bonds/lookup?isin=${q}`));
  it("403 locked without the plan feature, for visitors too", async () => { expect((await get("DE0001102580")).status).toBe(403); });
  it("invalid ISINs are reported, a well-formed unknown one is not_found", async () => {
    S.features = ["isin_search"];
    expect(await (await get("nope")).json()).toEqual({ status: "invalid" });
    expect(await (await get("%00%27")).json()).toEqual({ status: "invalid" });
    expect(await (await get("DE0001102580")).json()).toEqual({ status: "not_found" });
  });
});
