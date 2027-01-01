/**
 * The weekly backup of this site's database (schema app included) is made by the central lm-op-model backup to OneDrive, Monday only
 * (Livio, 16 Dec 2026). lm-op-model publishes the result on its public status page; this reads the 10bonds entry. Its validatedAt is set
 * only after the dump was restored into a scratch database and its tables and rows counted, so it stands for both the backup and the restore test.
 * Returns null when the status cannot be read: callers must say "unknown", never "old".
 */
export const CENTRAL_STATUS_URL = "https://lm-op-model.fly.dev/api/version";
/** Monday-only backups: a validated backup up to 8 days old is current (secval, and the admin page's backup line). */
export const CENTRAL_BACKUP_MAX_AGE_DAYS = 8;

export type CentralBackupStatus = {
  /** The last backup that passed its restore test; null = not published. */
  validatedAt: string | null;
  /** true = the last run failed (ok:false), whatever the age of validatedAt; null = the status does not say. */
  failed: boolean | null;
};

export function statusOf(status: unknown): CentralBackupStatus {
  const e = (status as { centralBackup?: { apps?: Record<string, { validatedAt?: unknown; ok?: unknown }> } } | null)?.centralBackup?.apps?.["10bonds"];
  const t = typeof e?.validatedAt === "string" ? Date.parse(e.validatedAt) : NaN;
  return { validatedAt: Number.isFinite(t) ? new Date(t).toISOString() : null, failed: typeof e?.ok === "boolean" ? !e.ok : null };
}

/** red = last run failed, or the last good backup is older than the allowed age; unknown = the status cannot be read or does not say. */
export function backupLevel(s: CentralBackupStatus, now: number = Date.now()): "ok" | "red" | "unknown" {
  if (s.failed) return "red";
  if (s.validatedAt && now - Date.parse(s.validatedAt) > CENTRAL_BACKUP_MAX_AGE_DAYS * 86_400_000) return "red";
  return s.failed === false && s.validatedAt ? "ok" : "unknown";
}

export async function centralBackupStatus(fetchFn: typeof fetch = fetch): Promise<CentralBackupStatus> {
  try {
    const r = await fetchFn(CENTRAL_STATUS_URL, { signal: AbortSignal.timeout(8_000), headers: { accept: "application/json" }, cache: "no-store" });
    if (r.ok) return statusOf(await r.json());
  } catch {
    // unreachable: unknown
  }
  return { validatedAt: null, failed: null };
}
