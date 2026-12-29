import { NextResponse } from "next/server";
import { canDownload } from "@/lib/adminDownload";

export const dynamic = "force-dynamic";

/** The code of the version that is running, as GitHub's own zip of that commit (the repository is public). */
export async function GET() {
  if (!(await canDownload())) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sha = process.env.RELEASE_SHA;
  const ref = sha && /^[0-9a-f]{40}$/.test(sha) ? sha : "main";
  return NextResponse.redirect(`https://github.com/1903978-prog/10bonds/archive/${ref}.zip`, { status: 302, headers: { "Cache-Control": "no-store" } });
}
