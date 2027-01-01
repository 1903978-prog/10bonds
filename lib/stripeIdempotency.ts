// Stripe idempotency for customer creation, which two servers could do at the same moment (Livio's payments-hardening order, 01 Jan 2027).
// Stripe answers a repeated Idempotency-Key with the first answer. The key includes a hash of the request's own content, so the same
// key always means the same request (Stripe refuses a key reused with different content). Nothing here calls Stripe.
import { createHash } from "node:crypto";

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined && x !== null).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)]));
  return v;
}

/** `scope` names the thing and its owner (e.g. "customer:42"). */
export function idempotencyKey(scope: string, params: Record<string, unknown>): string {
  const hash = createHash("sha256").update(JSON.stringify(canonical(params))).digest("hex").slice(0, 24);
  return `10bonds:${scope}:${hash}`;
}
