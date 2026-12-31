import { beforeEach, describe, expect, it, vi } from "vitest";

// What the public health routes promise (docs/HEALTH.md): honest status codes, no internal detail in the body (a database error text can
// name the host or schema), and the expensive self-check (/api/health/ranking) runs once at a time and is reused for 60 s.
const state = vi.hoisted(() => ({ dataError: null as Error | null, loadCalls: 0, loadError: null as Error | null, emailError: null as Error | null }));
const SECRET = "ep-secret-host-123.neon.tech password=hunter2";
vi.mock("@/lib/bonds", () => ({
  bondDataHealth: async () => { if (state.dataError) throw state.dataError; return { ok: true, source: "live", rows: 10 }; },
  loadBonds: async () => { state.loadCalls++; await new Promise((r) => setTimeout(r, 20)); if (state.loadError) throw state.loadError; return { bonds: [], source: "live", asOf: null }; },
}));
vi.mock("@/lib/bestTable", async (orig) => ({ ...(await orig<typeof import("@/lib/bestTable")>()), bestTable: async () => ({ caps: {} }) }));
vi.mock("@/lib/email", () => ({ emailStatus: async () => { if (state.emailError) throw state.emailError; return { keySet: true, fromSet: true, domain: "secret.example", domainVerified: true }; } }));

beforeEach(() => { state.dataError = null; state.loadCalls = 0; state.loadError = null; state.emailError = null; vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("/api/health (liveness) and /api/ready", () => {
  it("answer 200 JSON without touching any other module (no database, no Neon wake-up)", async () => {
    const { GET: health } = await import("@/app/api/health/route");
    const { GET: ready } = await import("@/app/api/ready/route");
    expect(health().status).toBe(200);
    expect(await health().json()).toEqual({ ok: true });
    expect((await ready()).status).toBe(200);
    expect(await ready().json()).toEqual({ ready: true });
  });
});

describe("/api/health/data", () => {
  it("is 200 with the counts when the copy is fine", async () => {
    const { GET } = await import("@/app/api/health/data/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("is 503 when the database cannot be read, and the body never contains the error text", async () => {
    state.dataError = new Error(`connect ECONNREFUSED ${SECRET}`);
    const { GET } = await import("@/app/api/health/data/route");
    const res = await GET();
    const text = await res.text();
    expect(res.status).toBe(503);
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("neon.tech");
    expect(JSON.parse(text).ok).toBe(false);
  });
});

describe("/api/health/email", () => {
  it("never shows the sender domain, and a failure is a clean 503 with no detail", async () => {
    const { GET } = await import("@/app/api/health/email/route");
    const ok = await GET();
    expect(await ok.text()).not.toContain("secret.example");
    state.emailError = new Error(SECRET);
    const bad = await GET();
    const text = await bad.text();
    expect(bad.status).toBe(503);
    expect(text).not.toContain("hunter2");
  });
});

describe("/api/health/ranking", () => {
  it("a failure is a clean 503 with no detail", async () => {
    state.loadError = new Error(SECRET);
    vi.resetModules();
    const { GET } = await import("@/app/api/health/ranking/route");
    const res = await GET();
    const text = await res.text();
    expect(res.status).toBe(503);
    expect(text).not.toContain("hunter2");
    expect(JSON.parse(text).ok).toBe(false);
  });
  it("concurrent calls share one run, and a call within 60 s reuses its answer (the public route cannot be used to burn CPU)", async () => {
    vi.resetModules();
    const { GET } = await import("@/app/api/health/ranking/route");
    const [a, b, c] = await Promise.all([GET(), GET(), GET()]);
    expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
    expect((await a.json()).ok).toBe(true);
    expect(state.loadCalls).toBe(1);
    expect((await GET()).status).toBe(200);
    expect(state.loadCalls).toBe(1);
  });
});
