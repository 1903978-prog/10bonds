import { NextResponse } from "next/server";
import { failJob } from "@/lib/creditResearchDb";
import { workerGate } from "@/lib/creditWorkerAuth";
import { isIsin } from "@/lib/creditResearchSchema";
import { creditBatch } from "@/lib/creditWorkerBatch";

export const dynamic = "force-dynamic";

/** The worker gives a job back with a reason; it is retried later with growing waits (5, 10, 20 ... minutes, five tries). */
export async function POST(req: Request) {
  // Not behind the night guard (09 Dec 2026): a result finished at night must be kept, not thrown away. Only claim/heartbeat/status/kb wait for 08:00 Bangkok.
  const g = await workerGate(req);
  if (g instanceof NextResponse) return g;
  const { workerId, body } = g;
  if (!isIsin(body.isin)) return NextResponse.json({ error: "isin" }, { status: 400 });
  const usage = { model: typeof body.model === "string" ? body.model : undefined, ms: typeof body.ms === "number" ? body.ms : undefined };
  // 11 Dec 2026 (Neon cost): a job held in this server's batch is given back with the next burst.
  if (creditBatch().fail(workerId, body.isin, String(body.error ?? "unknown error"), usage)) return NextResponse.json({ ok: true });
  const ok = await failJob(workerId, body.isin, String(body.error ?? "unknown error"), usage);
  return NextResponse.json({ ok }, { status: ok ? 200 : 409 });
}
