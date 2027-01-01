// Stripe idempotency for the two calls that two servers could make at the same moment (Livio's payments-hardening order, 01 Jan 2027).
// Stripe answers a repeated Idempotency-Key with the first answer. The key includes a hash of the request's own content, so the same
// key always means the same request (Stripe refuses a key reused with different content). Nothing here calls Stripe.
import { createHash } from "node:crypto";

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined && x !== null).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)]));
  return v;
}

/** `scope` names the thing and its owner (e.g. "customer:42"). With `now` and `bucketMs`, the key changes every bucket (a double click shares one, a click a minute later does not). */
export function idempotencyKey(scope: string, params: Record<string, unknown>, now?: number, bucketMs?: number): string {
  const hash = createHash("sha256").update(JSON.stringify(canonical(params))).digest("hex").slice(0, 24);
  const bucket = now !== undefined && bucketMs ? `:${Math.floor(now / bucketMs)}` : "";
  return `10bonds:${scope}${bucket}:${hash}`;
}

type OpenSession = { id: string; url?: string; metadata?: Record<string, string> };

/** Open checkout pages of the customer: the one made by this same click (same key) is reused, all others are closed. */
export function planCheckout(open: OpenSession[], key: string): { reuse: OpenSession | null; expire: OpenSession[] } {
  const reuse = open.find((o) => o.metadata?.idem === key && o.url) ?? null;
  return { reuse, expire: open.filter((o) => o !== reuse) };
}
