import { NextResponse } from "next/server";
import { allow, clientIp } from "@/lib/rateLimit";

/** Per-address cap for the public read-only data routes that had none (security round 2, 01 Jan 2027). One machine, in memory.
 *  The limit is generous (a page loads a handful of these); it only stops a script hammering the database-backed answers.
 *  Returns the 429 answer to send, or null when the request may go on. */
export function publicApiLimited(req: Request, name: string, max = 120, windowMs = 60_000): NextResponse | null {
  if (allow(`pub:${name}:${clientIp(req)}`, max, windowMs)) return null;
  return NextResponse.json({ error: "Too many requests." }, { status: 429, headers: { "Retry-After": "10", "Cache-Control": "no-store" } });
}
