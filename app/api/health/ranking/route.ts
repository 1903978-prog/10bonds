import { NextResponse } from "next/server";
import { loadBonds } from "@/lib/bonds";
import { bestTable, durationSteps } from "@/lib/bestTable";
import { rankBonds } from "@/lib/ranking";
import { bondNotch } from "@/lib/ratings";
import { LIMITS } from "@/lib/limits";

export const dynamic = "force-dynamic";

/**
 * Self-check on the data the site is serving (numbers only, no bond details):
 * for every horizon and rating level, the list at the slider maximum and at two targets below it must reach the target
 * (the target is a minimum). Unrated bonds must be absent.
 */
// The self-check costs about 18 s of CPU and the route is public: one run at a time, and the last answer is reused for 60 s, so repeated
// calls (or a crowd) cannot keep the server busy. A release check runs it once on a fresh process, so it always gets a real run.
let inflight: Promise<NextResponse> | null = null;
let last: { at: number; status: number; body: unknown } | null = null;
export async function GET() {
  if (last && Date.now() - last.at < 60_000) return NextResponse.json(last.body, { status: last.status, headers: { "Cache-Control": "no-store" } });
  inflight ??= run().finally(() => { inflight = null; });
  const res = await inflight;
  return NextResponse.json(await res.clone().json(), { status: res.status, headers: { "Cache-Control": "no-store" } });
}

async function run(): Promise<NextResponse> {
  try {
    const [data, table] = await Promise.all([loadBonds(), bestTable()]);
    const unrated = data.bonds.filter((b) => bondNotch(b) === null).length;
    let checked = 0;
    let atMaxGapWorst = 0;
    let belowGapWorst = 0;
    const failures: { duration: number; risk: number; target: number; average: number }[] = [];
    for (let risk = LIMITS.risk.min; risk <= LIMITS.risk.max; risk++) {
      for (const d of durationSteps()) {
        const cap = table.caps[String(risk)]?.[String(d)];
        if (cap === null || cap === undefined) continue;
        for (const target of [cap, cap - 0.3, cap - 0.8]) {
          if (target < LIMITS.ytm.min) continue;
          // Let other requests in between: the 540 lists below take about 18 s of CPU, and the site must keep answering meanwhile (a release check runs this).
          await new Promise((r) => setImmediate(r));
          const { results } = rankBonds(data.bonds, d, Math.round(target * 100) / 100, undefined, risk);
          if (!results.length) continue;
          const avg = results.reduce((s, r) => s + r.grossYtm!, 0) / results.length;
          checked++;
          // A list never yields less than its target (the target is a minimum). It may yield more, and at the
          // maximum it may be below the top 10's average when the duration rule holds the list back.
          const gap = Math.max(0, target - avg);
          if (target === cap) atMaxGapWorst = Math.max(atMaxGapWorst, gap);
          else belowGapWorst = Math.max(belowGapWorst, gap);
          if (gap > 0.005 && failures.length < 20) failures.push({ duration: d, risk, target: Math.round(target * 100) / 100, average: Math.round(avg * 100) / 100 });
        }
      }
    }
    const ok = unrated === 0 && failures.length === 0;
    const body = { ok, source: data.source, bonds: data.bonds.length, unrated, checked, atMaxGapWorst: +atMaxGapWorst.toFixed(3), belowGapWorst: +belowGapWorst.toFixed(3), failures };
    last = { at: Date.now(), status: ok ? 200 : 500, body };
    return NextResponse.json(body, { status: ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[health/ranking]", (e as Error).message.slice(0, 200));   // the reason stays in the server log (public route)
    return NextResponse.json({ ok: false, error: "the ranking self-check could not run (see the server log)" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
