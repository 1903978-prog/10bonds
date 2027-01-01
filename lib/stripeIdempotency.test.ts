import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/billing/checkout/route";
import { stripe } from "@/lib/stripe";
import { idempotencyKey } from "./stripeKeys";
import { newCustomerRequest } from "./stripeCustomer";

// No Stripe and no database: the client is mocked for the route, fetch is faked for the client itself.
const mocked = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@/lib/stripe", async (orig) => ({
  ...(await orig<typeof import("./stripe")>()),
  stripe: vi.fn((...a: unknown[]) => mocked.client(...a)),
  stripeConfigured: () => true,
  ensureStripePrices: async () => ({ prices: { plus_month: "price_1" } }),
}));
vi.mock("@/lib/accounts", () => ({ storedStripeCustomer: async () => null, claimStripeCustomer: async (_: number, id: string) => id }));
vi.mock("@/lib/currentUser", () => ({ currentUser: async () => ({ id: 7, email: "u7@x.test", stripeCustomerId: null, isAdmin: false, subscription: null }) }));
vi.mock("@/lib/promoServer", () => ({ activePromo: async () => null }));
vi.mock("@/lib/rateLimit", () => ({ allow: () => true }));

const buy = () => POST(new Request("https://10bonds.com/api/billing/checkout", { method: "POST", body: JSON.stringify({ plan: "plus", startNow: true }) }));

describe("checkout creates carry idempotency keys", () => {
  let sessions: { id: string; status: string }[];
  const creates = (path: string) => mocked.client.mock.calls.filter((c) => c[0] === "POST" && c[1] === path);
  beforeEach(() => {
    sessions = [];
    mocked.client.mockReset().mockImplementation(async (method: string, path: string) => {
      if (path === "/customers") return { id: "cus_1" };
      if (method === "GET") return { data: path === "/checkout/sessions" ? sessions : [] };
      return { id: "cs_new", url: "https://pay.test" };
    });
  });

  it("customer and session get a key", async () => {
    expect((await buy()).status).toBe(200);
    expect(creates("/customers")[0][3].idempotencyKey).toMatch(/^customer-create-7-[0-9a-f]{16}-\d+$/);
    expect(creates("/checkout/sessions")[0][3].idempotencyKey).toMatch(/^checkout-7-after-none-[0-9a-f]{16}-\d+$/);
  });

  it("a later attempt gets a new key, and only open sessions are closed", async () => {
    sessions = [{ id: "cs_b", status: "open" }, { id: "cs_a", status: "expired" }];
    await buy();
    expect(creates("/checkout/sessions/cs_b/expire")).toHaveLength(1);
    expect(creates("/checkout/sessions/cs_a/expire")).toHaveLength(0);
    expect(creates("/checkout/sessions")[0][3].idempotencyKey).toMatch(/^checkout-7-after-cs_b-/);
  });

  it("key: same intent and parameters repeat, other parameters or a later slot differ", () => {
    expect(idempotencyKey("a", { x: 1 }, 0)).toBe(idempotencyKey("a", { x: 1 }, 599_999));
    expect(idempotencyKey("a", { x: 1 }, 0)).not.toBe(idempotencyKey("a", { x: 2 }, 0));
    expect(idempotencyKey("a", { x: 1 }, 0)).not.toBe(idempotencyKey("a", { x: 1 }, 600_000));
    expect(newCustomerRequest({ id: 7, email: "u7@x.test" })[3].idempotencyKey).toContain("customer-create-7-");
  });
});

describe("the Stripe client", () => {
  let real: typeof stripe;
  beforeEach(async () => {
    real = (await vi.importActual<typeof import("./stripe")>("./stripe")).stripe;
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends the key as the Idempotency-Key header and waits out a 409 from the twin request", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 409 })).mockResolvedValue(new Response('{"id":"cus_1"}'));
    vi.stubGlobal("fetch", fetch);
    expect(await real("POST", "/customers", {}, { idempotencyKey: "k1" })).toEqual({ id: "cus_1" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][1].headers["Idempotency-Key"]).toBe("k1");
  });

  it("without a key: no header, no retry", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}", { status: 409 }));
    vi.stubGlobal("fetch", fetch);
    await expect(real("POST", "/customers")).rejects.toThrow("409");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].headers).not.toHaveProperty("Idempotency-Key");
  });
});
