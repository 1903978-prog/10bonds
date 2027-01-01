#!/usr/bin/env bash
# Nightly backup of the accounts database (schema "app") with a real restore test. Prints counts only, never data.
#   1. dump schema app from the live database (read only);
#   2. encrypt the dump (AES-256, key from BACKUP_KEY);
#   3. decrypt that encrypted file again and restore it into an empty database (RESTORE_URL);
#   4. compare table by table and foreign key by foreign key (scripts/backup-check.mjs): every table restored with
#      the same row count and content checksum as live (same snapshot as the dump), no orphan rows.
# Env: SOURCE_URL, RESTORE_URL, BACKUP_KEY, OUT (encrypted file to write). PG_RUN optionally prefixes the Postgres
# tools (CI runs them from a postgres:18 container so pg_dump is never older than the server).
set -euo pipefail
: "${SOURCE_URL:?}" "${RESTORE_URL:?}" "${BACKUP_KEY:?}" "${OUT:?}"
PG_RUN=${PG_RUN:-}
# pg_dump needs a direct connection; Neon's pooled host ("-pooler") does not support it.
SOURCE_URL=${SOURCE_URL/-pooler./.}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

check="$(dirname "$0")/backup-check.mjs"
PSQL_CHECK=(-X -q -A -t -F'|' -v ON_ERROR_STOP=1)
node "$check" sql > "$work/check.sql"

# One read-only snapshot serves both the dump and the live checksums, so writes made while this runs cannot
# cause a difference: live and restored must be exactly equal.
echo "== dump (schema app)"
coproc SRC { $PG_RUN psql "$SOURCE_URL" "${PSQL_CHECK[@]}"; }
src_pid=$SRC_PID
exec {src_out}<&"${SRC[0]}" {src_in}>&"${SRC[1]}"
eval "exec ${SRC[1]}>&-"
printf '%s\n' "set idle_in_transaction_session_timeout = 0;" \
  "begin isolation level repeatable read read only;" "select pg_export_snapshot();" >&"$src_in"
# SET and BEGIN print nothing (-q), so the first line out is the snapshot id.
read -r -t 120 snapshot <&"$src_out" || { echo "No snapshot from the live database."; exit 1; }
$PG_RUN pg_dump "$SOURCE_URL" --snapshot="$snapshot" --schema=app --no-owner --no-privileges --format=custom > "$work/app.dump"
{ cat "$work/check.sql"; echo "commit;"; } >&"$src_in"
exec {src_in}>&-
cat <&"$src_out" > "$work/live.txt"
wait "$src_pid"
echo "dump size: $(wc -c < "$work/app.dump") bytes, tables: $(grep -c '^table|' "$work/live.txt")"
[ -s "$work/app.dump" ] || { echo "Empty dump."; exit 1; }

echo "== encrypt"
openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_KEY -in "$work/app.dump" -out "$OUT"
sha256sum "$OUT" | cut -d' ' -f1 > "$OUT.sha256"

echo "== restore test (from the encrypted file)"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY -in "$OUT" -out "$work/restored.dump"
cmp -s "$work/app.dump" "$work/restored.dump" || { echo "Decrypted file differs from the dump."; exit 1; }
$PG_RUN psql "$RESTORE_URL" -X -q -c "drop schema if exists app cascade"
$PG_RUN pg_restore --dbname="$RESTORE_URL" --no-owner --no-privileges --exit-on-error < "$work/restored.dump"
$PG_RUN psql "$RESTORE_URL" "${PSQL_CHECK[@]}" < "$work/check.sql" > "$work/restored.txt"

echo "== compare rows, content and foreign keys (live / restored)"
node "$check" compare "$work/live.txt" "$work/restored.txt" && echo "Restore test passed." || { echo "Restore test FAILED."; exit 1; }
