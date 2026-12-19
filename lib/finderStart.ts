/**
 * The landing page's buttons open the finder with the list already showing (owner decision A, 28/10/2026): the visitor
 * does not have to press the finder's own button a second time. The consent box sits on top of the list as the only step.
 * Set by the landing just before the finder mounts, read once by the finder.
 *
 * "Faster first view" (owner, 19 Dec 2026): the landing hero has its own horizon and risk choice next to the button, so
 * "Show 10 bonds for these settings" opens the list with exactly those settings. The choice travels the same way.
 */
export type StartRisk = "low" | "mid" | "high";
export type StartChoice = { duration: number; risk: StartRisk };

let listRequested = false;
let startChoice: StartChoice | null = null;
export const requestFinderList = (choice?: StartChoice) => {
  listRequested = true;
  startChoice = choice ?? null;
};
export const takeFinderListRequest = (): boolean => {
  const r = listRequested;
  listRequested = false;
  return r;
};
/** The landing's horizon and risk choice, read once (null when the finder was opened without one). */
export const takeFinderStartChoice = (): StartChoice | null => {
  const c = startChoice;
  startChoice = null;
  return c;
};

/**
 * The "Return & risk" slider position for a landing risk choice, out of `count` positions (1 = lowest risk, `count` =
 * highest return). "mid" is the middle position, the finder's own default (15 of 30); "low" and "high" sit at one sixth
 * and five sixths of the way (5 and 25 of 30).
 */
export function startPosition(risk: StartRisk, count: number): number {
  if (!Number.isFinite(count) || count < 1) return 1;
  const f = risk === "low" ? 1 / 6 : risk === "high" ? 5 / 6 : 1 / 2;
  return Math.min(count, Math.max(1, Math.ceil(count * f)));
}
