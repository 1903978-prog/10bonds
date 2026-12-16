/**
 * The weekly backup of this site's database (schema app included) is made by the central lm-op-model backup to OneDrive, Monday only
 * (Livio, 16 Dec 2026). lm-op-model publishes the result on its public status page; this reads the 10bonds entry. Its validatedAt is set
 * only after the dump was restored into a scratch database and its tables and rows counted, so it stands for both the backup and the restore test.
 * Returns null when the status cannot be read: callers must say "unknown", never "old".
 */
export const CENTRAL_STATUS_URL = "https://lm-op-model.fly.dev/api/version";
/** Monday-only backups: a validated backup up to 8 days old is current (used by secval, outside this repository). */
export const CENTRAL_BACKUP_MAX_AGE_DAYS = 8;

export function validatedAtOf(status: unknown): string | null {
  const v = (status as { centralBackup?: { apps?: Record<string, { validatedAt?: unknown }> } } | null)?.centralBackup?.apps?.["10bonds"]?.validatedAt;
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export async function centralBackupValidatedAt(fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const r = await fetchFn(CENTRAL_STATUS_URL, { signal: AbortSignal.timeout(8_000), headers: { accept: "application/json" }, cache: "no-store" });
    if (!r.ok) return null;
    return validatedAtOf(await r.json());
  } catch {
    return null;
  }
}
