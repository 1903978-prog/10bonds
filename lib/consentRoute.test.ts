import { beforeEach, describe, expect, it, vi } from "vitest";

const recordConsent = vi.fn(async () => undefined);
vi.mock("@/lib/accounts", () => ({ accountsConfigured: () => true, hasConsent: async () => false, recordConsent }));
vi.mock("@/lib/currentUser", () => ({ currentUser: async () => null }));

const post = async (body: unknown) => {
  const { POST } = await import("@/app/api/consent/route");
  return POST(new Request("https://10bonds.com/api/consent", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "fly-client-ip": `10.0.0.${Math.floor(Math.random() * 250)}` } }));
};

describe("/api/consent (11 Dec 2026 audit)", () => {
  beforeEach(() => recordConsent.mockClear());
  it("a blank request from a visitor without a visitor id stores nothing and answers 400", async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ visitorId: "x" })).status).toBe(400); // too short to be a real id
    expect(recordConsent).not.toHaveBeenCalled();
  });
  it("a visitor with a valid visitor id is still recorded", async () => {
    const r = await post({ lang: "it", visitorId: "abcd1234-efgh" });
    expect(r.status).toBe(200);
    expect(recordConsent).toHaveBeenCalledTimes(1);
  });
});
