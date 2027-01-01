import { backupLevel, centralBackupStatus } from "@/lib/centralBackup";
import { formatDateTime } from "@/lib/formatDate";

const LOOK = { ok: "border-line bg-white text-mute", red: "border-red-600 bg-red-50 font-semibold text-red-700", unknown: "border-line bg-white text-mute" };

/** The central weekly backup of this site's database, on the admin home page: red when the last run failed or the last good one is too old. */
export default async function AdminBackupStatus() {
  const s = await centralBackupStatus();
  const level = backupLevel(s);
  const head = s.failed ? "Database backup FAILED on its last run." : level === "red" ? "Database backup is too old." : level === "ok" ? "Database backup OK." : "Database backup status unknown.";
  return (
    <p className={`mx-auto mb-4 max-w-6xl rounded-lg border px-4 py-2 text-sm ${LOOK[level]}`} role={level === "red" ? "alert" : undefined} data-testid="admin-backup-status" data-level={level}>
      {head} {s.validatedAt ? `Last good backup (restore tested): ${formatDateTime(s.validatedAt)}.` : ""}
    </p>
  );
}
