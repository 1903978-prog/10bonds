import { NextResponse } from "next/server";
import { nightGuard } from "@/lib/nightGuard";
import { noteWorker } from "@/lib/creditResearchDb";
import { workerGate } from "@/lib/creditWorkerAuth";
import { isIsin } from "@/lib/creditResearchSchema";
import { creditBatch } from "@/lib/creditWorkerBatch";

export const dynamic = "force-dynamic";

/** Keeps the lease on a job during a long step and records the stage. 409: the lease was lost, the worker drops the job.
 *  11 Dec 2026 (Neon cost): a job held in this server's batch is kept alive in memory; the database is used only for a job it does not hold. */
export async function POST(req: Request) {
  const closed = nightGuard(); // 00:00-08:00 Bangkok: 503 + Retry-After before any database work
  if (closed) return closed;
  const g = await workerGate(req);
  if (g instanceof NextResponse) return g;
  const { workerId, body } = g;
  const isin = body.isin;
  if (!isIsin(isin)) return NextResponse.json({ error: "isin" }, { status: 400 });
  const stage = typeof body.stage === "string" ? body.stage : "working";
  noteWorker(workerId, { model: body.model, host: body.host, isin, stage });
  const ok = await creditBatch().beat(workerId, isin, stage);
  return NextResponse.json({ ok }, { status: ok ? 200 : 409 });
}
