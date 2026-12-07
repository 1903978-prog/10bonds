import { NextResponse } from "next/server";
import { nightGuard } from "@/lib/nightGuard";
import { claimJob, seedAllBondJobs, isPaused, referenceCases, touchWorker, workerIdleCached, markWorkerIdle, idleGeneration } from "@/lib/creditResearchDb";
import { workerGate } from "@/lib/creditWorkerAuth";
import { loadBondsByIsin } from "@/lib/bonds";

export const dynamic = "force-dynamic";

/** The worker asks for its next job (this call is also its heartbeat). Paused: it gets no job and waits. */
export async function POST(req: Request) {
  const closed = nightGuard(); // 00:00-08:00 Bangkok: 503 + Retry-After before any database work
  if (closed) return closed;
  const g = await workerGate(req);
  if (g instanceof NextResponse) return g;
  const { workerId, body } = g;
  // The worker reports Ollama or qwen3:8b missing instead of claiming: it is seen as connected but not able to work (monitoring shows the difference).
  const notReady = body.ready === false ? (body.notReady === "model-missing" ? "model-missing" : "ollama-down") : null;
  await touchWorker(workerId, { model: body.model, host: body.host, isin: null, stage: notReady ?? "idle", version: body.version, diag: body.diag });
  if (notReady) return NextResponse.json({ paused: false, job: null, notReady });
  if (await isPaused()) return NextResponse.json({ paused: true, job: null });
  if (workerIdleCached()) return NextResponse.json({ paused: false, job: null });          // nothing was waiting in the last 10 minutes (a new job or an admin action clears this): no database work
  const seen = idleGeneration();
  let job = await claimJob(workerId);
  if (!job) { await seedAllBondJobs().catch((e) => console.error("[credit-research] seed", (e as Error).message)); job = await claimJob(workerId); }
  if (!job) { markWorkerIdle(seen); return NextResponse.json({ paused: false, job: null }); }
  await touchWorker(workerId, { model: body.model, host: body.host, isin: job.isin, stage: "claimed" });
  // What the site already knows about the bond: the worker researches the rest.
  const found = (await loadBondsByIsin([job.isin]).catch(() => []))[0]?.bond;
  const known = found ? { name: found.name, issuer: found.issuer, country: found.country, currency: found.currency, coupon: found.coupon, maturity: found.maturity, seniority: found.seniority ?? null, couponType: found.couponType ?? null, ratingSp: found.ratingSp, ratingMoodys: found.ratingMoodys, ratingFitch: found.ratingFitch } : null;
  // Reference cases (owner's worked examples) seed the retrieval: their LEI and the official source pages to read first.
  const ref = (await referenceCases().catch(() => [])).find((r) => r.isin === job.isin);
  const data = ref?.data as { sources?: { url: string; label: string; priority: number }[] } | undefined;
  const hints = ref ? { lei: ref.lei ?? null, issuer: ref.issuer, sources: (data?.sources ?? []).map((x) => ({ url: x.url, label: x.label, priority: x.priority })) } : null;
  return NextResponse.json({ paused: false, job: { ...job, known, hints } });
}
