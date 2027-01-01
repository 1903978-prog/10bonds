/** A search number that cannot be a year count, a percentage or a risk score (for example duration=1e9) is refused at once; in-range and slightly off values are still clamped. */
export function absurdSearchParam(params: URLSearchParams): string | null {
  for (const key of ["duration", "ytm", "risk"] as const) {
    const raw = params.get(key);
    if (raw === null) continue;
    const n = Number(raw);
    if (Number.isFinite(n) && (n < 0 || n > 100)) return key;
  }
  return null;
}
