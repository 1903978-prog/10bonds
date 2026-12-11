import { NextResponse } from "next/server";
import { nightGuard } from "@/lib/nightGuard";
import { seedAllBondJobs, isPaused, touchWorker, noteWorker, workerIdleCached, markWorkerIdle, idleGeneration } from "@/lib/creditResearchDb";
import { workerGate } from "@/lib/creditWorkerAuth";
import { creditBatch } from "@/lib/creditWorkerBatch";

export const dynamic = "force-dynamic";

/** The worker asks for its next job (this call is also its heartbeat). Paused: it gets no job and waits.
 *  11 Dec 2026 (Neon cost): jobs come from a batch held in memory (lib/creditWorkerBatch.ts); only a new batch touches the database. */
export async function POST(req: Request) {
  const closed = nightGuard(); // 00:00-08:00 Bangkok: 503 + Retry-After before any database work
  if (closed) return closed;
  const g = await workerGate(req);
  if (g instanceof NextResponse) return g;
  const { workerId, body } = g;
  // The worker reports Ollama or qwen3:8b missing instead of claiming: it is seen as connected but not able to work (monitoring shows the difference).
  const notReady = body.ready === false ? (body.notReady === "model-missing" ? "model-missing" : "ollama-down") : null;
  const ask = { model: body.model, host: body.host, isin: null, version: body.version, diag: body.diag };
  if (notReady) { await touchWorker(workerId, { ...ask, stage: notReady }); return NextResponse.json({ paused: false, job: null, notReady }); }
  noteWorker(workerId, { ...ask, stage: "idle" });                 // memory only; written with the next burst
  if (await isPaused()) { await creditBatch().releaseWaiting(workerId); await touchWorker(workerId, { ...ask, stage: "idle" }); return NextResponse.json({ paused: true, job: null }); }
  if (workerIdleCached()) return NextResponse.json({ paused: false, job: null });          // nothing was waiting in the last 10 minutes (a new job or an admin action clears this): no database work
  const seen = idleGeneration();
  const batch = creditBatch();
  let job = await batch.next(workerId);
  if (!job) { await seedAllBondJobs().catch((e) => console.error("[credit-research] seed", (e as Error).message)); job = await batch.next(workerId); }
  if (!job) { markWorkerIdle(seen); await touchWorker(workerId, { ...ask, stage: "idle" }); return NextResponse.json({ paused: false, job: null }); }
  noteWorker(workerId, { ...ask, isin: job.isin, stage: "claimed" });
  return NextResponse.json({ paused: false, job });
}
