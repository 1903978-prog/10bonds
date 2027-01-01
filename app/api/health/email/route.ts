import { NextResponse } from "next/server";
import { emailStatus } from "@/lib/email";

export const dynamic = "force-dynamic";

/** Whether e-mails can be sent (key set, sender domain verified in Resend). No secrets. */
export async function GET() {
  try {
    const { domain: _domain, ...status } = await emailStatus(); // the sender domain is not needed publicly
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[health/email]", (e as Error).message.slice(0, 200));
    return NextResponse.json({ ok: false, error: "status could not be read, see the server log" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
