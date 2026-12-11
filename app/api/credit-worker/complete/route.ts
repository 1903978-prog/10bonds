import { NextResponse } from "next/server";
import { completeJob } from "@/lib/creditResearchDb";
import { parseResult, isIsin } from "@/lib/creditResearchSchema";
import { workerGate } from "@/lib/creditWorkerAuth";
import { enrichFromFeed } from "@/lib/creditFeedFacts";
import { loadBondsByIsin } from "@/lib/bonds";
import { creditBatch } from "@/lib/creditWorkerBatch";

export const dynamic = "force-dynamic";

/** The worker sends the facts the local model extracted plus their sources. The SERVER validates them, calculates IR and BR and publishes one atomic version. */
export async function POST(req: Request) {
  // Not behind the night guard (09 Dec 2026): a result finished at night must be kept, not thrown away. Only claim/heartbeat/status/kb wait for 08:00 Bangkok.
  const g = await workerGate(req);
  if (g instanceof NextResponse) return g;
  const { workerId, body } = g;
  if (!isIsin(body.isin)) return NextResponse.json({ error: "isin" }, { status: 400 });
  const p = parseResult(body.isin, body.result);
  if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
  // 11 Dec 2026 (Neon cost): a job held in this server's batch is published with the next burst (same validation, scoring and atomic publication, later).
  // 202 without a "status" field: the worker reads the HTTP status, and a text status in the body would hide it.
  const queued = creditBatch().complete(workerId, body.isin, p.facts, p.usage);
  if (queued) return NextResponse.json(queued, { status: 202 });
  // Gaps in what the worker found (grade, seniority, issuer type) are filled from the site's own data copy.
  const bond = (await loadBondsByIsin([body.isin]).catch(() => []))[0]?.bond ?? null;
  const r = await completeJob(workerId, enrichFromFeed(p.facts, bond), p.usage);
  return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: r.code });
}
