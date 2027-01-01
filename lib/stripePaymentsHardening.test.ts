import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stripe, verifySignature } from "./stripe";
import { idempotencyKey, planCheckout } from "./stripeIdempotency";

const secret = "whsec_test_secret";
const payload = '{"type":"x"}';
const now = 1_800_000_000;
const sig = (t = now, s = secret, p = payload) => createHmac("sha256", s).update(`${t}.${p}`).digest("hex");

describe("verifySignature is strict about the v1 value", () => {
  it("accepts a valid signature, key rotation (two v1) and upper-case hex", () => {
    expect(verifySignature(payload, `t=${now},v1=${sig()}`, secret, now)).toBe(true);
    expect(verifySignature(payload, `t=${now},v1=${"0".repeat(64)},v1=${sig()}`, secret, now)).toBe(true);
    expect(verifySignature(payload, `t=${now},v1=${sig().toUpperCase()}`, secret, now)).toBe(true);
  });
  it("rejects a valid signature with anything after it (Buffer.from(hex) used to drop the tail)", () => {
    expect(verifySignature(payload, `t=${now},v1=${sig()}+junk`, secret, now)).toBe(false);
    expect(verifySignature(payload, `t=${now},v1=${sig()}zz`, secret, now)).toBe(false);
    expect(verifySignature(payload, `t=${now},v1=${sig()}00`, secret, now)).toBe(false);
    expect(verifySignature(payload, `t=${now},v1=${sig().slice(0, 62)}`, secret, now)).toBe(false);
    expect(verifySignature(payload, `t=${now},v1=`, secret, now)).toBe(false);
  });
  it("still refuses wrong secret, changed body, old timestamp, missing header", () => {
    expect(verifySignature(payload, `t=${now},v1=${sig(now, "other")}`, secret, now)).toBe(false);
    expect(verifySignature(payload + " ", `t=${now},v1=${sig()}`, secret, now)).toBe(false);
    expect(verifySignature(payload, `t=${now - 301},v1=${sig(now - 301)}`, secret, now)).toBe(false);
    expect(verifySignature(payload, null, secret, now)).toBe(false);
  });
});

describe("idempotency keys", () => {
  const params = { email: "a@b.c", metadata: { user_id: 1, app: "10bonds" } };
  it("same content gives the same key, in any property order", () => {
    expect(idempotencyKey("customer:1", params)).toBe(idempotencyKey("customer:1", { metadata: { app: "10bonds", user_id: 1 }, email: "a@b.c" }));
  });
  it("another account, another e-mail or another plan gives another key", () => {
    const k = idempotencyKey("customer:1", params);
    expect(idempotencyKey("customer:2", params)).not.toBe(k);
    expect(idempotencyKey("customer:1", { ...params, email: "x@b.c" })).not.toBe(k);
  });
  it("checkout keys share a minute and differ across minutes", () => {
    const p = { line_items: [{ price: "price_a", quantity: 1 }] };
    expect(idempotencyKey("checkout:1", p, 60_000 * 10 + 5_000, 60_000)).toBe(idempotencyKey("checkout:1", p, 60_000 * 10 + 59_000, 60_000));
    expect(idempotencyKey("checkout:1", p, 60_000 * 10, 60_000)).not.toBe(idempotencyKey("checkout:1", p, 60_000 * 11, 60_000));
    expect(idempotencyKey("checkout:1", { line_items: [{ price: "price_b", quantity: 1 }] }, 600_000, 60_000)).not.toBe(idempotencyKey("checkout:1", p, 600_000, 60_000));
  });
});

describe("planCheckout", () => {
  it("reuses the page made by the same click and closes the rest", () => {
    const a = { id: "cs_a", url: "https://pay/a", metadata: { idem: "K" } };
    const b = { id: "cs_b", url: "https://pay/b", metadata: { idem: "OLD" } };
    expect(planCheckout([b, a], "K")).toEqual({ reuse: a, expire: [b] });
  });
  it("closes every open page when none is from this click", () => {
    const b = { id: "cs_b", url: "https://pay/b", metadata: {} };
    expect(planCheckout([b], "K")).toEqual({ reuse: null, expire: [b] });
  });
});

// A fake Stripe over fetch: no network, no real key. It remembers answers by Idempotency-Key, like Stripe does.
describe("stripe() with a fake Stripe", () => {
  const customers: string[] = [];
  const answers = new Map<string, unknown>();
  const seen: (string | null)[] = [];
  beforeEach(() => {
    customers.length = 0; answers.clear(); seen.length = 0;
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fake");
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      const key = init.headers["Idempotency-Key"] ?? null;
      seen.push(key);
      await new Promise((r) => setTimeout(r, 5));
      if (key && answers.has(key)) return new Response(JSON.stringify(answers.get(key)), { status: 200 });
      const created = { id: `cus_${customers.length + 1}` };
      customers.push(created.id);
      if (key) answers.set(key, created);
      return new Response(JSON.stringify(created), { status: 200 });
    }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("two servers creating the customer at once get one customer", async () => {
    const params = { email: "a@b.c", metadata: { user_id: 7 } };
    const key = idempotencyKey("customer:7", params);
    const [x, y] = await Promise.all([stripe("POST", "/customers", params, { idempotencyKey: key }), stripe("POST", "/customers", params, { idempotencyKey: key })]);
    expect(x.id).toBe(y.id);
    expect(customers).toHaveLength(1);
  });
  it("sends the key only on POST, and none when not asked", async () => {
    await stripe("POST", "/customers", {}, { idempotencyKey: "K1" });
    await stripe("POST", "/customers", {});
    await stripe("GET", "/customers", {}, { idempotencyKey: "K2" });
    expect(seen).toEqual(["K1", null, null]);
  });
});
