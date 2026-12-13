import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Retired 13 Dec 2026 (owner decision): allowing usage statistics no longer earns anything, because consent must be
 * freely given (GDPR art. 7(4)). The route stays only to answer old browsers with 410 Gone; it grants nothing and
 * reads or writes no data. The old database columns are left as they are (no schema change).
 */
export async function POST() {
  return NextResponse.json({ ok: false, granted: false, error: "This offer has ended." }, { status: 410 });
}
