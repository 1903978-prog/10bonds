# W04: Dropbox removal (01 Jan 2027)

## Done
- `scripts/dropbox-upload.mjs` uploads nothing now; it prints the OneDrive message and exits 1. No workflow called it.
- `docs/rebuild-from-zero.md`, `docs/OPERATIONS.md`: OneDrive rule; restore commands for older encrypted files kept.
- `lib/noDropbox.test.ts` fails if code, scripts or workflows call Dropbox.
- Left as history: `docs/livio-asks.md`, `docs/requirements-register-31-dec-2026.md`, `CLAUDE.md`, the RED path pattern in `docs/delegation/policy.json` and its test.
- No backup file was deleted. No workflow was changed.

## OneDrive coverage: NOT confirmed
- **The central backup of 10bonds is not current.** Read-only check of `https://lm-op-model.fly.dev/api/version` on 01 Jan 2027:
  `centralBackup.runAt` = 29 Dec 2026, `apps.10bonds` = `ok: false`, `validatedAt` = 21 Dec 2026 (11 days old; limit 8 days).
  `lib/centralBackup.ts` reads only `validatedAt`, not `ok`. To be diagnosed in lm-op-model.
- That the copy lands in the folder `CLAUDE WEEKLY B-UP` (OneDrive itself was not opened).
- That the code and git history are in the OneDrive copy. The old upload design included code zip and history bundle; this repository has nothing that sends them to OneDrive.
- The key, format and restore steps of the central copy.
- Whether old Dropbox files, the Dropbox app and the `DROPBOX_*` GitHub secrets still exist (not checked; nothing deleted).
