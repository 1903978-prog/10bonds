# What we asked Livio (search this before asking anything — Rule 4)

# RULE ZERO — NEVER ASK LIVIO TO DO THINGS (Livio, 2/11/2026, "the worst thing you can do"): before any request to him, exhaust every way Claude, a thread, a tool or a script can do it; build one-click scripts for anything on his computer; add repos/settings yourself; never repeat steps he already received. Only a physical, legal or over-ceiling-money act may be asked, with one link and one reply word. Full text: /mnt/project-files/working-rules/never-ask-livio-2026-11-02.md

## LIVIO'S TIME — v4 ADDITIONS (2/11/2026; full text: /mnt/project-files/working-rules/protect-livio-time-v4-2026-11-02.md)

- LINKS: every message prints full clickable https:// URLs for every page, PR, thread, admin route, file, plus a "Links:" line at the end. Never "PR #468" alone, never generic /admin when a specific route exists. Open each link first (200 as the right role) and label it truthfully.
- STEPS when he must act: numbered steps, exact button names, a link per step, expected result, minimal reply, why Claude cannot.
- CHECK BEFORE ASKING: memory, chat, threads, repo, admin state, docs/livio-asks.md. Done or answered already = do not ask. If Claude can do it, do it.
- ASK ONLY for: money over ceiling, legal loosening, irreversible actions, things only he can physically do.
- Small decisions: just do, one line. Re-read the draft before posting (verified this turn, labels right, no repeats, Bangkok/CET). Own mistakes: one line, then fix.
- Self-score daily, target 9.9/10 (log in the v4 file).


Times Bangkok. Add a row for every new ask and its outcome.

| Date | What we asked Livio | Why | Outcome |
|---|---|---|---|
| 2026-10-18 | Add a GitHub Actions secret (menu directions given) | Only he can create account secrets | He asked for full direct links in every manual step, never menu paths |
| 2026-10-24 | Test iPhone results PR #151 before the thread closed | Thread was left open "for testing" | He said close threads right after merge; he reopens if wrong |
| 2026-10-27 | Multiple A/B lists on risk bands, newsletter version, benchmarks | Open design choices | Answered "1a 2b" style; his later spec overrides earlier A/Bs |
| 2026-10-27 | "Try the site" with unverified state | Wanted a human check | Complaint: lost time; threads must verify themselves |
| 2026-10-28 | Admin links /admin/bond-efficiency and /admin/methodology shared before deploy finished | Announce new pages | "Page not found"; link gate rule created (no link until deploy verified) |
| 2026-10-28 | A/B on a point his own spec had already answered | Missed the spec | Complaint; check specs before asking |
| 2026-10-28 | Approve one manual "Deploy to Fly" run (about 0.15 USD, 8 min) per batch | Deploys cost money and the sandbox cannot build | Approved for deploy 386 to 387 (live 14:41 Bangkok); each further deploy needs his yes |
| 2026-10-28 | Does he or anyone connected hold bonds or get paid by issuers, brokers or data vendors? | Needed before weekly email can send | Unanswered; weekly email sending stays OFF |
| 2026-10-28 | Press "Send test to me" then "Switch sending ON" at https://10bonds.com/admin/weekly-email | Safety gate on the weekly email | Pending (blocked by the question above) |
| 2026-10-28 | Names and credentials for the About page team section | Page stays neutral without them | Pending; section stays neutral |
| 2026-10-28 | Confirm 30 or fewer shown snapshot rows (public hides identical repeats) | Snapshots 28-31 show fewer than 30 | Kept hidden; ask only if he wants all 30 |
| 2026-10-29 | Headline wording (Mathematics-based vs AI-based) | Pasted audits disagreed | Livio 13:38: "AI-based Bond portfolios", final; live 14:42 |
| 2026-10-29 | Time-protection rules failed again | Rules lived in an optional skill | Moved into CLAUDE.md top block plus Stop hook (this change) |

## Standing delegation

Standing delegation for routine releases (Livio's mandate of 21 Nov 2026). Rules: `docs/delegation/policy.json` (GREEN / AMBER / RED), checks: `scripts/delegation.mjs`, evidence: `docs/release-register.json`. A release may run under id `AUTO-<first 12 of the commit>` instead of a per-release GO only if (1) a row below is ACTIVE, names Livio and a date, and holds the SHA-256 of the policy file exactly as it is on main (editing the policy ends the delegation until Livio records a new row), (2) the owner-set repository variable `RELEASE_DELEGATION` is exactly `ACTIVE` (Livio's pause switch; set it to anything else, or delete it, and every automatic release stops), (2b) the owner-set repository variable `RELEASE_POLICY_SHA256` equals that same hash, and the change is judged by the policy on the commit that is LIVE now, never by the one in the change (so a branch cannot rewrite its own rules or activate itself), (3) the change is GREEN or AMBER and passes the machine checks (CI success and the nightly backup time read from the GitHub API, not from files; no destructive SQL; no new e-mail, payment or secret-reading code; no edit or deletion of an existing test or check; AMBER also needs impact, a reversible migration and the live commit as rollback target; the independent review PASS by someone other than the author is recorded but is an attestation, not provable). RED (credentials, payments, legal wording, auth, admin, workflows, release gate, this policy, CLAUDE.md, anything unclassified) always needs Livio's own exact-SHA GO. Not enforced by technology until confirmed: UNVERIFIED / NOT APPLIED for repository variable permissions, branch protection and environment rules. Changing this section or the policy is RED.

| ID | Policy sha256 | Activated by / date | Status |
| --- | --- | --- | --- |
| DEL-0001 | f9d54bb7fa9c246312af93fb1a7c210035632ce93f2c32a5cb0a06d3887d7f88 | Livio, 21 Nov 2026 (one-click GO, card press cmsg_01K34RJUbirwQDuhsprEPmoK2jTHREtrGM1gAKV3169BNY) | ACTIVE |

## Release approvals

A 10bonds release (deploy.yml) or rollback (rollback.yml) runs only if a row below is APPROVED by Livio for that workflow and, for a deploy, for the EXACT 40-character commit. Enforced by `scripts/release-gate.mjs` (reads this file from main, fails closed) and `scripts/release-claim.mjs` (single use, claimed in the database before anything reaches Fly). Since 10B-0007; added after 10e5eb2f was deployed on 12 Nov 2026 04:47 UTC without a GO. An emergency rollback (previous image, nothing rebuilt) may run without a row only with a written reason (40+ characters); it is labelled EMERGENCY and recorded. No row is ever added after the fact.

| ID | App | Workflow | Exact SHA | Scope | Approved by / date | Status |
| --- | --- | --- | --- | --- | --- | --- |
| REL-0001 | 10bonds | deploy | f0615d2431924fa57625223df573b017aed5213f | #510: credit worker 24/7, fail-closed release gate, one owner e-mail | Livio, 14 Nov 2026 06:00 UTC ("GO 10bonds #510 f0615d2431924fa57625223df573b017aed5213f") | APPROVED |
| REL-0002 | 10bonds | deploy | 06258777c6b558b83d773029ca03732ccf6aca2c | #513 (release claim fix) with #510: credit worker 24/7, fail-closed release gate, one owner e-mail | Livio, 14 Nov 2026 06:36 UTC ("GO 10bonds #513 06258777c6b558b83d773029ca03732ccf6aca2c") | APPROVED |
| REL-0004 | 10bonds | deploy | 61adc02bc95b10c02a59a6f0b61f6d383326d850 | #518 release-policy docs and tests, #520 Stripe webhook guard, #521 credit-worker verify script, #522 credit research citation integrity, #526 uptime probe during deploys, #530 CI runs checks on release-approval PRs | Livio, 16 Nov 2026 15:35 UTC ("Approve deploy" on the decision card for main 61adc02bc95b10c02a59a6f0b61f6d383326d850; he had earlier approved b8559842f4f878726d62103ae4634bb590209e13 for deploy, and 61adc02 is that commit plus the #530 workflow line) | APPROVED |
| REL-0005 | 10bonds | deploy | 8b15c2a604c943dfe65f3b375ffe70091ef4a606 | #534 Finder: main button waits until the page has loaded (chart overlay fix); merged into main as 21d56148 (merge commit, same code) | Livio, 17 Nov 2026 01:52 UTC (chat: "approve 8b15c2a604c943dfe65f3b375ffe70091ef4a606") | APPROVED |
| REL-0006 | 10bonds | deploy | 740ab9b11f8e99c7ec7aaaa0ddcef53a56722b9a | main tip: #534 Finder button waits for page load + #532 view tabs above the chart (chart overlay fix) + REL-0005 row; replaces REL-0005, which the gate refused because #532 merged after it | Livio, 17 Nov 2026 02:57 UTC (chat: "approve 740ab9b11f8e99c7ec7aaaa0ddcef53a56722b9a") | APPROVED |
| REL-0007 | 10bonds | deploy | 82bb180b3564224fe4b3daa04625d08929265f8a | #533 Diversification teaser: backdrop so the text no longer collides with the blurred bars (2 files, no database change); merged into main as c07c0d89 (merge commit, same code) | Livio, 20 Nov 2026 15:35 UTC (one-click GO 82bb180 on project-chat card cmsg_01K34RJUbirwQDuhsprEPmoK713CvRXiBLpixyFNEMFMga; button presses cmsg_01K34RJUbirwQDuhsprEPmoK7MMgxQDemXKBXALBHMgLHh, cmsg_01K34RJUbirwQDuhsprEPmoKDEHnsxxsUXtzGS3vDvf8gB) | APPROVED |
| REL-0008 | 10bonds | deploy | aca3bd154fd4ef9c29bf95eaa48b428239e203af | main tip: #533 Diversification teaser backdrop (2 files, no database change) + #538 docs-only (REL-0007 row and one-click approval rule in CLAUDE.md); replaces REL-0007, whose deploy the gate blocked because CLAUDE.md also differed | Livio, 20 Nov 2026 16:18 UTC (one-click GO aca3bd1 on project-chat card cmsg_01K34RJUbirwQDuhsprEPmoK2riaS2X36Bq9grm1dGPnCJ; button press cmsg_01K34RJUbirwQDuhsprEPmoK5Wz8qM5Ey7cKe7QKEGU4yJ) | APPROVED |
| REL-0009 | 10bonds | deploy | a047a9be027921d1a1ec7b799dd579173ea02b81 | #542 Auth: admin 2FA code asked once at each new sign-in (no mid-session code), one retry of the account read so a database hiccup is not shown as signed out; 30-day fixed session unchanged; no database or secret change; merged into main as 4f3dfe8f (merge commit, same code) | Livio, 21 Nov 2026 09:36 UTC (one-click GO a047a9b on project-chat card cmsg_017bhioB5cFbzLd3kVYJFiMS8U6KcpAHfj2bnBe8scFUqQ, button go_10bonds_pr542_a047a9b) | APPROVED |
| REL-0010 | 10bonds | deploy | 25b0452d94985de39eafb27392735021d67f90f4 | #548 Settings read from memory for 10 minutes so the Neon database can sleep (lib/settingsCache.ts, lib/accounts.ts; the weekly-send switches and the backup-alert marker stay uncached); no database, secret or workflow change; merged into main as 25b0452d (merge commit) | Livio, 03 Dec 2026 (one-click GO "✅ Approve 10bonds 25b0452d" on the exact-commit card in the project chat) | APPROVED |

## Production change approvals

A manual production data change (repair, bulk update, destructive migration, TRUNCATE, DROP) runs only if a row below is APPROVED by Livio for that exact change. Enforced by `scripts/prod-change-gate.mjs` inside the workflow (fails closed), not by habit. A row is single-use: set status to USED after the run. Print the code hash with `node scripts/prod-change-gate.mjs --workflow <key> --hash`. Routine app writes, bond imports, subscriptions, visitor events and scheduled calculations are not covered.

| ID | Exact change | Workflow | Code hash | Est. rows | Reversible | Backup + restore evidence | Rollback plan | Approved by / date | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHG-0001 | #497 link repair: add 45 foreign keys, null 76,880 portfolio run links, no deletions | db-link-repair | (code changed since; not reusable) | 76880 | Partly: links nulled, restore from backup | Backup 10 Nov 09:56Z; restore test passed (run 42781638182) | Restore from backup | Conditional only: "Livio GO 10 Nov" as cited in commit messages (original text not retained, scope not confirmed to cover apply) | EXECUTED-NOT-AUTHORIZED |

Audit history of CHG-0001 (corrected 11 Nov 2026). Proven from GitHub: the apply ran on 10 Nov 11:46-11:47Z in workflow run 42810015367 (check run 11:40Z, run 42809321792), started by workflow_dispatch from the GitHub account 1903978-prog on main a73c612, with no technical approval gate in the workflow. Not proven: whether a person or a Claude session typed the dispatch (both act through that account; no log separates them). The earlier approval was conditional ("Livio GO 10 Nov", wording only quoted in commit messages); his stricter conditions (isolated-copy page checks, row-count reconciliation, fresh backup plus restore test just before, visitor re-creation on hold until the 18-26 Oct cause is known) were written 11 Nov 01:13Z, after the run. The run therefore is recorded as EXECUTED-NOT-AUTHORIZED: it happened without the approval conditions being met or independently provable, even though a backup (10 Nov 09:56Z) existed. It cannot be reused (status is not APPROVED and the code changed).

How an approval is now proven (a line in this file is never enough): (1) a row here, APPROVED, bound to the code hash; (2) a click by Livio on the GitHub Environment `production-change` for that exact run, read back from GitHub's approvals record; (3) backup AND restore test both under 26 h old, read from the database; (4) an atomic single-use claim row `prod_change_claim:<ID>` in app.settings: reruns, second dispatches and concurrent runs are blocked. Inputs are validated (`CHG-0000` only) and passed through environment variables, never pasted into shell text.

Known limits of the gate (11 Nov 2026, from the independent review): the repository cannot enforce GitHub settings. For the approval click to be independent, Settings > Environments > production-change must have Livio as required reviewer and deployment branches limited to `main`; until it does, the apply job fails closed (no recorded approval). Claude sessions and Livio share one GitHub account, so "who clicked" cannot be separated by login. Repository-level secrets are readable by every workflow; moving the write login into the environment is a settings change not made here. The claim row lives in the database: a restore from backup would erase it, so after any run set the row status to USED here.

Rules history: `/mnt/project-files/working-rules/` holds older drafts; the CLAUDE.md block supersedes them.
