/**
 * CSRF guard (W7 security review, 31 Dec 2026). Sign-in cookies are SameSite=Lax; this adds a server-side check so a page on
 * another website can never make a browser change anything here, even if a browser or a sub-domain weakens that cookie rule.
 *
 * A browser always sends `Origin` on a cross-site POST. If it is present and is not our own host, the request is refused.
 * Requests with no Origin (Stripe's webhook, the credit worker, scheduled callers, curl) are not browser form posts and pass:
 * they carry their own signature or bearer key.
 */
const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function crossSiteWrite(method: string, pathname: string, origin: string | null, host: string | null, canonicalHost?: string | null): boolean {
  if (!UNSAFE.has(method.toUpperCase()) || !pathname.startsWith("/api/")) return false;
  if (origin === null) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return true; // "null" (sandboxed frame) or garbage: not our page
  }
  const own = [host, canonicalHost, canonicalHost ? `www.${canonicalHost}` : null].filter(Boolean).map((h) => String(h).toLowerCase());
  return !own.includes(originHost);
}
