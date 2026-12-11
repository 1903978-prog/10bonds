import { NextResponse } from "next/server";
import { nightGuard } from "@/lib/nightGuard";
import { creditBatch } from "@/lib/creditWorkerBatch";
import { workerGate } from "@/lib/creditWorkerAuth";

export const dynamic = "force-dynamic";

/** The workers' shared memory. { op: "get", keys: [...] } reads, { op: "put", entries: { key: object } } writes. Keys are domain:<issuer>, dead:<host>, fin:<issuer>.
 *  11 Dec 2026 (Neon cost): answered from memory; writes reach the database with the next burst (lib/creditWorkerBatch.ts). */
export async function POST(req: Request) {
  const closed = nightGuard(); // 00:00-08:00 Bangkok: 503 + Retry-After before any database work
  if (closed) return closed;
  const g = await workerGate(req);
  if (g instanceof NextResponse) return g;
  const { body } = g;
  if (body.op === "get" && Array.isArray(body.keys)) return NextResponse.json({ values: await creditBatch().kbGet(body.keys.filter((k): k is string => typeof k === "string")) });
  if (body.op === "put" && body.entries && typeof body.entries === "object" && !Array.isArray(body.entries)) return NextResponse.json(await creditBatch().kbPut(body.entries as Record<string, unknown>));
  return NextResponse.json({ error: "op" }, { status: 400 });
}
