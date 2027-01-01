import type { PsiResult } from "./google";
import { isEuMarket, type SeoMarket } from "./input";
import { getSeoSetting } from "./store";

/** The US and UK share the English pages, so they share one PageSpeed run (stored as "en"). */
export const psiKey = (m: SeoMarket) => (isEuMarket(m) ? m : "en");

/** PageSpeed results per language home page. */
export async function storedPsi(market: SeoMarket): Promise<{ psi: PsiResult | null; error: string | null }> {
  const raw = await getSeoSetting(`psi_${psiKey(market)}`);
  const err = await getSeoSetting(`psi_error_${psiKey(market)}`);
  try {
    return { psi: raw ? (JSON.parse(raw) as PsiResult) : null, error: err };
  } catch {
    return { psi: null, error: err };
  }
}
