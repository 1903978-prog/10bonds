import { createHmac, timingSafeEqual } from "node:crypto";
import { nightGuard } from "@/lib/nightGuard";
import { NextResponse } from "next/server";
import { takeSnapshot } from "@/lib/seo/daily";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Daily snapshot of the search numbers, called by GitHub Actions (seo-daily.yml) with an HMAC of "seo-daily" keyed by ACCOUNTS_DATABASE_URL. */
export async function POST(req: Request) {
  const closed = nightGuard(); // 00:00-08:00 Bangkok: 503 + Retry-After before any database work
  if (closed) return closed;
  const key = process.env.ACCOUNTS_DATABASE_URL;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!key || !given) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const want = createHmac("sha256", key).update("seo-daily").digest("hex");
  if (given.length !== want.length || !timingSafeEqual(Buffer.from(given), Buffer.from(want))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const report = await takeSnapshot(true).catch((e) => {
    console.error("SEO daily snapshot failed:", (e as Error).message);
    return { fetched: false, error: (e as Error).message.slice(0, 200) };
  });
  // The report holds states, counts and dates only. The workflow prints it and fails when nothing was saved.
  return NextResponse.json({ ok: report.fetched, report }, { status: report.fetched ? 200 : 500 });
}
