import { capsFor } from "./lib/bestTable";
import { sliderFor } from "./lib/sliderCache";
import { TERMS } from "./lib/limits";
import { runLow } from "./lib/highsSolver";
import { loadBondsFor } from "./lib/bonds";
import { coherentBuild } from "./lib/frontierCache";
import { servedBands } from "./lib/riskBandsServe";
import { ALL_FILTERS, buildSnapshot } from "./lib/sliderSnapshot";
import { loadBandConfig } from "./lib/riskBandsStore";
import { activeMethodology, bandTableOf } from "./lib/methodologyChoice";
import { warmFrontiers } from "./lib/frontierCache";

// Warm-up of the slider maximums and the 30 slider positions of the default search (EUR, all sizes).
// DISABLED as an automatic job (owner mandate, 02 Dec 2026: no database activity outside the weekly Monday 08:00 Bangkok run and visitors' own requests).
// It used to run 3 s after every start and every 30 minutes, which kept the Neon compute awake around the clock. The code stays; call warm() by hand if wanted.
// Runs as low priority: a customer's own search jumps ahead of the warm-up in the solver's queue.
const warm = () => {
  if (process.memoryUsage().rss > 650 * 1024 * 1024) return Promise.resolve();
  return runLow(warmAll);
};
async function warmAll() {
  const f = { currency: "EUR", size: "100k" } as const;
  try {
    // First the bond table and the saved lists (database reads only), so the first visitor's list is at hand.
    const src = await loadBondsFor(f);
    for (const t of TERMS) await coherentBuild(src, f, t.duration).catch(() => {});
    // The stored risk-band lists of the three terms (what the first click reads).
    await loadBandConfig().catch(() => {});
    for (const t of TERMS) await servedBands(f, t.duration).catch(() => {});
    // The methodology chosen at /admin/methodology: its stored set is read too (Methodology 4 has its own bands; Methodology 1 its own frontier).
    const meth = await activeMethodology();
    if (meth === 4) for (const t of TERMS) await servedBands(f, t.duration, await bandTableOf(4)).catch(() => {});
    if (meth === 1) { warmFrontiers(src, f, TERMS.map((t) => t.duration)); for (const t of TERMS) await sliderFor(f, t.duration, "m1", true).catch(() => {}); }
    await capsFor(f);
    for (const t of TERMS) await sliderFor(f, t.duration, "spread", true);
    // A new price batch with its stored lists ready: assemble, check and publish the 90-position snapshot (database reads and light arithmetic only; no solver).
    for (const sf of ALL_FILTERS) await buildSnapshot("auto", sf).catch((e) => console.error("[warm] slider snapshot:", (e as Error).message));
  } catch (e) {
    console.error("[warm] failed:", (e as Error).message);
  }
}

/** Manual only. Nothing calls this on a timer any more. */
export const warmNow = warm;

/** Called by instrumentation.ts at boot: now a no-op, so a start or release (day or night) makes no database read. */
export async function warmAtBoot() {
  return;
}
