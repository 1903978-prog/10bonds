import { createHash } from "node:crypto";

/**
 * Stripe idempotency keys: two identical create calls with the same key make one object, and the second gets the first answer again.
 * The key carries a hash of the parameters (Stripe rejects a reused key with different parameters) and a 10-minute slot: Stripe
 * also replays a stored server error for 24 hours, so without the slot one Stripe hiccup would block that account for a day.
 */
export function idempotencyKey(intent: string, params: Record<string, unknown>, now = Date.now()): string {
  const hash = createHash("sha256").update(JSON.stringify(params)).digest("hex").slice(0, 16);
  return `${intent}-${hash}-${Math.floor(now / 600_000)}`;
}
