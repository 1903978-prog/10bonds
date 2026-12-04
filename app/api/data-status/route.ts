import { NextResponse } from "next/server";
import { publicLastUpdate } from "@/lib/bonds";

export const dynamic = "force-dynamic";

/** Public: when the bond prices were last updated (the newest push of the nightly copy). One time only, from memory (renewed in the database window, lib/idleWindow.ts). */
export async function GET() {
  const lastUpdate = await publicLastUpdate().catch(() => null);
  return NextResponse.json({ lastUpdate }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" } });
}
