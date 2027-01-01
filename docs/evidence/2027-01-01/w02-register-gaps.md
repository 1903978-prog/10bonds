# Release register backfill: what is not in `history` (01 Jan 2027)

Source: GitHub Actions runs of `deploy.yml` (jobs checked: every added run has `deploy` = success; for #548 that is attempt 1) and the Release approvals rows of `docs/livio-asks.md` on `main` read through the GitHub API. Dates are the run's creation date in UTC.

Added: every successful run from #520 (REL-0009) to #565 (REL-0060). Each was matched to its approval id by the run title. `sha` is the deployed commit; the note holds the approved commit from the approval row.

Runs since #520 left out because they did not succeed:

| Run number | Run id | Approval | Result |
|---|---|---|---|
| 524 | 47637779490 | REL-0013 | failure at the gate, deploy skipped |
| 526 | 47644455937 | REL-0015 | failure at the gate, deploy skipped |
| 528 | 47733459748 | REL-0019 | startup failure, no jobs |
| 534 | 47753113025 | REL-0025 | deploy job failed |
| 535 | 47753739165 | REL-0026 | deploy job failed |
| 545 | 48777721840 | REL-0036 | failure at the gate, deploy skipped |

REL-0039 (#548, run 48917089592) IS in `history`: attempt 1 deployed successfully (jobs checked); a later attempt 2 of the same run was blocked at the gate, which is what the run list shows.

Deploy approval rows with no deploy run: REL-0005 (replaced by REL-0006), REL-0050 (no run found; REL-0051 covers the same pull request). REL-0017, 0018, 0053, 0055 and 0057 are merge-only rows. No row for REL-0003 exists.

Not covered: runs before #513 (before the release gate) and the four `rollback.yml` runs of 26 Oct 2026.
