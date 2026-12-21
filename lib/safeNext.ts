/**
 * The page to return to after sign-in: same site only. Browsers drop tabs and line breaks inside URLs, so "/\t/evil.com"
 * would become "//evil.com"; anything with control characters or backslashes is refused, and the result must stay on our origin.
 */
export function safeNext(n: string | null | undefined, origin: string): string | null {
  if (!n || !n.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(n)) return null;
  try {
    const u = new URL(n, origin);
    if (u.origin !== new URL(origin).origin) return null;
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}
