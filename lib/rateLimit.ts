// Small in-memory limit for sign-in and sign-up attempts (one machine).
// Least-recently-used order: every touch moves a key to the end, and when the map is full only the keys nobody touched for
// longest are dropped. It is never wiped in one go, so flooding it with new keys cannot reset a lockout that is being hit.
const hits = new Map<string, number[]>();
export const MAX_KEYS = 20_000;

function put(key: string, list: number[]): void {
  hits.delete(key);
  hits.set(key, list);
  while (hits.size > MAX_KEYS) {
    const oldest = hits.keys().next().value;
    if (oldest === undefined) break;
    hits.delete(oldest);
  }
}

export function allow(key: string, max = 10, windowMs = 15 * 60_000, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    put(key, recent);
    return false;
  }
  recent.push(now);
  put(key, recent);
  return true;
}

export function clientIp(req: Request): string {
  const ip = req.headers.get("fly-client-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const mapped = ip.match(/^(?:\[)?::ffff:(\d{1,3}(?:\.\d{1,3}){3})(?:\])?$/i);
  if (mapped) return mapped[1]; // an IPv4 address written in IPv6 form counts as that IPv4 address
  return ip.includes(":") ? ipv6Prefix(ip) : ip;
}

/** An IPv6 address counts by its /64 network (one home or phone gets a whole /64, so single addresses are free to rotate). */
export function ipv6Prefix(ip: string): string {
  const bare = ip.replace(/^\[|\](:\d+)?$/g, "").split("%")[0].toLowerCase();
  const [head, tail] = bare.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined && tail ? tail.split(":") : [];
  const groups = tail !== undefined ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "") || "0").join(":")}::/64`;
}

/** True when `key` already has `max` or more recorded hits in the window. Records nothing. */
export function blocked(key: string, max: number, windowMs = 15 * 60_000, now = Date.now()): boolean {
  const list = hits.get(key);
  if (!list) return false;
  put(key, list); // a lockout that is being tried stays fresh, so it is never the one dropped
  return list.filter((t) => now - t < windowMs).length >= max;
}

/** Records one hit (a failed sign-in) without checking the limit. */
export function record(key: string, now = Date.now()): void {
  const list = hits.get(key) ?? [];
  list.push(now);
  put(key, list);
}

/** Forgets the hits for a key (a correct sign-in, or a password reset by e-mail link, unlocks the account). */
export function clearHits(key: string): void {
  hits.delete(key);
}
