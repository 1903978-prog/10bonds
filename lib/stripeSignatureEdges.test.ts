import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySignature } from "./stripe";

// Edge cases of the webhook signature check (money path): clock skew in both directions, key rotation (several v1 values), malformed hex.
const secret = "whsec_test", body = '{"type":"x"}', now = 1_800_000_000;
const sig = (b: string, s: string, t: number) => createHmac("sha256", s).update(`${t}.${b}`).digest("hex");

describe("verifySignature edges", () => {
  it("accepts the tolerance edge (300 s) in both directions and refuses one second beyond", () => {
    for (const d of [-300, 300]) expect(verifySignature(body, `t=${now + d},v1=${sig(body, secret, now + d)}`, secret, now)).toBe(true);
    for (const d of [-301, 301]) expect(verifySignature(body, `t=${now + d},v1=${sig(body, secret, now + d)}`, secret, now)).toBe(false);
  });
  it("accepts when ANY v1 value matches (Stripe sends two while a secret is being rotated), refuses when none does", () => {
    const good = sig(body, secret, now), old = sig(body, "whsec_old", now);
    expect(verifySignature(body, `t=${now},v1=${old},v1=${good}`, secret, now)).toBe(true);
    expect(verifySignature(body, `t=${now},v1=${good},v1=${old}`, secret, now)).toBe(true);
    expect(verifySignature(body, `t=${now},v1=${old},v1=${old}`, secret, now)).toBe(false);
  });
  it("a signature for another timestamp, a v0 value, truncated hex or non-hex text never passes", () => {
    const good = sig(body, secret, now);
    expect(verifySignature(body, `t=${now + 1},v1=${good}`, secret, now)).toBe(false);
    expect(verifySignature(body, `t=${now},v0=${good}`, secret, now)).toBe(false);
    expect(verifySignature(body, `t=${now},v1=${good.slice(0, 62)}`, secret, now)).toBe(false);
    expect(verifySignature(body, `t=${now},v1=zzzz`, secret, now)).toBe(false);
    expect(verifySignature(body, `t=${now},v1=`, secret, now)).toBe(false);
  });
  it("missing or unusable timestamp is refused, and never throws", () => {
    const good = sig(body, secret, now);
    for (const h of [`v1=${good}`, `t=,v1=${good}`, `t=abc,v1=${good}`, `t=NaN,v1=${good}`, `t=Infinity,v1=${good}`, ",,,", "=", "t", ""]) expect(() => verifySignature(body, h, secret, now)).not.toThrow();
    for (const h of [`v1=${good}`, `t=,v1=${good}`, `t=abc,v1=${good}`, `t=Infinity,v1=${good}`]) expect(verifySignature(body, h, secret, now)).toBe(false);
  });
  it("a signature made with an empty secret does not pass against the real one", () => {
    expect(verifySignature(body, `t=${now},v1=${sig(body, "", now)}`, secret, now)).toBe(false);
  });
});

// Known, not changed here (lib/stripe.ts is a RED file): Buffer.from(x, "hex") drops a trailing odd/non-hex tail, so "<valid signature>0" is accepted.
// It is harmless (the real HMAC is still required) but a strict /^[0-9a-f]{64}$/ check is cleaner; proposed in the W8 report.
