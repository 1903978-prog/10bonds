import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StripeError, stripe, verifySignature } from "./stripe";
import { idempotencyKey } from "./stripeIdempotency";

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
});

// A fake Stripe over fetch: no network, no real key. Like Stripe it remembers answers by Idempotency-Key and answers 409
// idempotency_key_in_use to a second call that arrives while the first is still running.
describe("stripe() with a fake Stripe", () => {
  const customers: string[] = [];
  const answers = new Map<string, unknown>();
  const running = new Set<string>();
  const seen: (string | null)[] = [];
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  beforeEach(() => {
    customers.length = 0; answers.clear(); running.clear(); seen.length = 0;
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fake");
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      const key = init.headers["Idempotency-Key"] ?? null;
      seen.push(key);
      if (key && answers.has(key)) return json(answers.get(key));
      if (key && running.has(key)) return json({ error: { code: "idempotency_key_in_use", message: "secret internal detail acct_123" } }, 409);
      if (key) running.add(key);
      await new Promise((r) => setTimeout(r, 40));
      const created = { id: `cus_${customers.length + 1}` };
      customers.push(created.id);
      if (key) { answers.set(key, created); running.delete(key); }
      return json(created);
    }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("two servers creating the customer at once get one customer (409 while the first runs, then the first answer)", async () => {
    const params = { email: "a@b.c", metadata: { user_id: 7 } };
    const key = idempotencyKey("customer:7", params);
    const [x, y] = await Promise.all([stripe("POST", "/customers", params, { idempotencyKey: key }), stripe("POST", "/customers", params, { idempotencyKey: key })]);
    expect(x.id).toBe(y.id);
    expect(customers).toHaveLength(1);
    expect(seen.length).toBeGreaterThan(2); // the second call was told 409 at least once and asked again with the same key
    expect(new Set(seen)).toEqual(new Set([key]));
  });
  it("gives up cleanly when the key stays busy: a fixed message, nothing from Stripe's answer", async () => {
    running.add("BUSY");
    const err = await stripe("POST", "/customers", {}, { idempotencyKey: "BUSY" }).catch((e) => e);
    expect(err).toBeInstanceOf(StripeError);
    expect(err.status).toBe(409);
    expect(err.message).not.toMatch(/secret|acct_/);
    expect(seen).toHaveLength(4); // first try + 3 retries, then stop
  });
  it("does not retry other errors", async () => {
    const f = fetch as unknown as ReturnType<typeof vi.fn>;
    f.mockClear();
    f.mockResolvedValueOnce(json({ error: { code: "x", message: "bad" } }, 400));
    await expect(stripe("POST", "/customers", {}, { idempotencyKey: "K" })).rejects.toMatchObject({ status: 400 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("sends the key only on POST, and none when not asked", async () => {
    await stripe("POST", "/customers", {}, { idempotencyKey: "K1" });
    await stripe("POST", "/customers", {});
    await stripe("GET", "/customers", {}, { idempotencyKey: "K2" });
    expect(seen).toEqual(["K1", null, null]);
  });
});
