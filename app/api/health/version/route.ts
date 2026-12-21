// Which commit is live and under which release approval (10B-0007). Set by deploy.yml (flyctl deploy --env). No database by default.
// dbReads (13 Dec 2026): the in-memory read meter (lib/readMeter.ts). Public: MB and calls per hour only. The largest queries (their fixed
// SQL text) are shown only to the signed-in admin with ?reads=1 (21 Dec 2026: query text reveals the schema, so it is not public).
import { readSummary } from "@/lib/readMeter";
import { currentUser } from "@/lib/currentUser";
// A release made any other way shows "unknown", which the release audit treats as not approved.
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const sha = process.env.RELEASE_SHA;
  const approval = process.env.RELEASE_ID;
  const wantsDetail = new URL(req.url).searchParams.get("reads") === "1";
  const admin = wantsDetail ? await currentUser().then((u) => !!u?.isAdmin, () => false) : false;
  const reads = readSummary(8).map((h) => (admin ? h : { hour: h.hour, mb: h.mb, calls: h.calls }));
  return Response.json({ sha: sha && /^[0-9a-f]{40}$/.test(sha) ? sha : "unknown", approval: approval && /^(REL-\d{4}|EMERGENCY|AUTO)$/.test(approval) ? approval : "unknown", dbReads: reads }, { headers: { "cache-control": "no-store" } });
}
