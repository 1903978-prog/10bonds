import { NextResponse } from "next/server";
import { currentUser } from "@/lib/currentUser";
import { pendingIsins, publicRatings } from "@/lib/creditResearchDb";
import { allow, clientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/** Admin with two-factor done; any failure to read the session counts as "not an admin". */
async function isAdmin(): Promise<boolean> {
  const u = await currentUser().catch(() => null);
  return !!(u?.isAdmin && u.adminState === "ok");
}

/**
 * Admin only (owner decision, 13 Dec 2026; was public since 1/11/2026): IR and BR of up to 50 ISINs, derived from the local
 * LLM research worker, plus the ISINs still being researched. The only caller is the admin "GPT rate" column (lib/gptStore.ts),
 * which polls this while some are pending. Everyone else gets 403 with empty lists and no data.
 */
export async function GET(req: Request) {
  if (!allow(`credit-ratings:${clientIp(req)}`, 120, 60_000)) return NextResponse.json({ error: "slow down" }, { status: 429, headers: { "Retry-After": "10" } });
  if (!(await isAdmin())) return NextResponse.json({ ratings: {}, pending: [] }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const isins = (new URL(req.url).searchParams.get("isins") ?? "").split(",").map((s) => s.trim().toUpperCase());
  try {
    if (!isins.some(Boolean)) return NextResponse.json({ ratings: {}, pending: await pendingIsins() }, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json(await publicRatings(isins), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ratings: {}, pending: [] });
  }
}
