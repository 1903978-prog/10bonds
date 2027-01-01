import { NextResponse } from "next/server";
import { isBangkokNight, secondsUntilBangkokMorning } from "./weeklySchedule";
import { nightGuardOff } from "./config";

/**
 * For every automatic or inbound route (webhooks, scheduled callers, the credit worker): from 00:00 to 08:00 Bangkok it answers
 * 503 + Retry-After BEFORE any database work, so the database can sleep. Returns null when the route may go on.
 * A person's own click in the daytime is never blocked. Set NIGHT_GUARD=off only for an emergency.
 */
export function nightGuard(now: Date = new Date()): NextResponse | null {
  if (nightGuardOff() || !isBangkokNight(now)) return null;
  return NextResponse.json({ error: "closed overnight (00:00-08:00 Bangkok)" }, { status: 503, headers: { "Retry-After": String(secondsUntilBangkokMorning(now)), "Cache-Control": "no-store" } });
}
