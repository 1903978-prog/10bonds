# Requirements register and compliance audit — 31 Dec 2026

Worker W10, 10BONDS hardening run. Scope: what Livio asked since 01 Oct 2026, and whether the live repository obeys the standing rules. Read-only audit of `origin/main` (5a2eecb, REL-0058 merged). Nothing deployed, nothing written to production, no workflow, release gate, `CLAUDE.md` or `docs/livio-asks.md` edited.

Sources read: `CLAUDE.md`, `docs/livio-asks.md` (57 REL rows, 1 CHG row, DEL-0001), `docs/decisions.md` (DEC-0001 to DEC-0005), `docs/execution-ledger.md`, `docs/OPERATIONS.md`, `docs/delegation/*`, `docs/release-register.json`, `docs/methodology-backlog.md`, 567 merged PRs since 01 Oct 2026, `git log --since=2026-10-01` (279 commits on main). Notion not used. Not verified: anything on Livio's computers, Fly, Neon, OneDrive or GitHub settings (no access from here).

Status: DONE = in code or docs and checked there; PARTIAL; NOT DONE; DROPPED-BY-DECISION. "Who": Claude or Livio-only.

## A. Requirements register

| # | What Livio asked | Date | Source | Status | Evidence | Next step | Who |
|---|---|---|---|---|---|---|---|
| R01 | Only Livio approves releases; no second reviewer or approving review; AI review and CI stay mandatory | 14 Nov 2026 | CLAUDE.md EEN-REL-001 | DONE (policy) | `scripts/release-gate.mjs`, `scripts/release-claim.mjs`, 57 REL rows, `lib/releasePolicy.test.ts` | Branch protection and environment rules stay UNVERIFIED / NOT APPLIED until confirmed in GitHub settings | Livio-only (settings) |
| R02 | Exact-SHA GO for every merge/deploy; single-use claim; no direct `fly deploy`; no automatic deploy on push | 14 Nov 2026 | CLAUDE.md, 10B-0007 | DONE | `deploy.yml` is `workflow_dispatch` only; about 45 manual deploy runs since 14 Nov | Fix stale text in OPERATIONS.md (done in this PR) | Claude |
| R03 | One-click GO cards, never typed approvals; merge + deploy one card | 20 Nov 2026 | CLAUDE.md | DONE | rows REL-0007 onward cite card presses | none | Claude |
| R04 | Fast release flow (ready PR, merge not squash, approval row on same branch, evidence check) | 06 Dec 2026 | CLAUDE.md, REL-0017/0018 | DONE | `scripts/release-evidence.mjs`, `npm run preflight` | none | Claude |
| R05 | Standing delegation for routine releases | 21 Nov 2026 (active 21 Dec) | CLAUDE.md, DEL-0001 | PARTIAL | policy.json, DEL-0001 ACTIVE; `release-register.json` `releases` is empty; all 40+ releases since 21 Dec still ran as REL-* owner GO | Livio decides whether to use AUTO-*; `RELEASE_DELEGATION` and `RELEASE_POLICY_SHA256` stay his (UNVERIFIED) | Livio-only |
| R06 | `main` protection: PR + CI, no force push, 0 human reviews | 14 Nov 2026 | CLAUDE.md | NOT DONE / UNVERIFIED | cannot be read from the repo | Livio confirms or applies in repository settings | Livio-only |
| R07 | Lenovo uses only `qwen3:8b`; every request sets `keep_alive` | 04 Nov 2026 | CLAUDE.md | DONE with leftovers | `worker.mjs:20-22` `ONLY_MODEL`; chat call sets `keep_alive: "30m"` (line 582); embeddings disabled (line 529) | Remove dead BGE-M3 code (finding F5; file is RED) | Claude |
| R08 | Credit worker 24/7, pinned, no e-mail alerts | 12 Nov 2026 | execution-ledger 10B-0005/0006 | PARTIAL | #510, #588, #589, #606; worker alerts read from `/api/credit-worker/status` | Lenovo side (reinstall of v2026-12-25.1) cannot be seen from here | Livio-only (his computer) |
| R09 | Dates written `03 Nov 2026` everywhere | 04 Nov 2026 | CLAUDE.md | PARTIAL | `lib/formatDate.ts`, #504, #582, #612, `lib/finderDateRule.test.ts` | IT/FR/DE pages still localized (open question); see F2 | Livio-only (decision), then Claude |
| R10 | Only the nightly live check may e-mail Livio | 13 Nov 2026 | CLAUDE.md, 10B-0008 | DONE | `lib/ownerEmails.test.ts`; link-crawl and backup e-mails removed | Data watch goes red and GitHub e-mails him (F8) | Claude proposes, Livio decides |
| R11 | GitHub Actions cost under 50 cents/day: no push triggers, concurrency with cancel-in-progress, draft PRs skip CI | 28 Oct 2026 | CLAUDE.md | PARTIAL | no workflow has a push trigger; only 2 have `schedule`; 29 of 49 workflows have no `concurrency` group (F6) | Proposed workflow edits below (RED) | Claude (propose), Livio GO |
| R12 | Weekly schedule only; one heavy run Monday 08:00 Bangkok | 02 Dec 2026 | OPERATIONS.md | DONE | `weekly-monday.yml`, `lib/weeklySchedule.test.ts` | Doc says nightly live check is manual but it has `workflow_run` (F9) | Claude |
| R13 | No routine workers (no persistent runner, scheduled agents) | standing | CLAUDE.md | DONE | one `setInterval` in `lib/idleWindow.ts` (in-app 6 h database window, not a worker) | none | Claude |
| R14 | Backups only to OneDrive, folder `CLAUDE WEEKLY B-UP`; no Dropbox | 29 Dec 2026 | CLAUDE.md, #616 | PARTIAL | `backup.yml` manual, keeps no file (#621); `lib/centralBackup.ts` reads central status | Dropbox leftovers F3; folder name appears only in CLAUDE.md, never in code or docs (F4) | Claude / Livio-only for OneDrive side |
| R15 | Monday-only central backup, Neon 7-day restore | 16 Dec / 21 Dec 2026 | OPERATIONS.md | DONE (docs) | #599, #598; restore history 7 days is a Neon setting, not verified | none | Livio-only (Neon) |
| R16 | Database rules: SCHEMA-CHECKLIST, TABLE-GATE, SCHEMA-REVIEW | 04 Dec 2026 | CLAUDE.md, DEC-0001 to 0003 | DONE | `lib/schemaGuard.test.ts`, `docs/schema-map.md`, #558, #619 | Monthly schema review: no record that one ran in Dec | Claude (when a session opens) |
| R17 | Drop empty table `app.bond_prices_daily` (approved in principle) | 10 Dec 2026 | DEC-0005 | PARTIAL | inert workflow merged (REL-0053) | Needs its own CHG row, fresh backup, environment click | Livio-only (click) |
| R18 | Weekly e-mail stays OFF until conflict question answered | 28 Oct 2026 | livio-asks | NOT DONE | row says Unanswered / Pending | Livio answers or drops | Livio-only |
| R19 | Names and credentials for About page team section | 28 Oct 2026 | livio-asks | NOT DONE | Pending; section neutral | Livio supplies or drops | Livio-only |
| R20 | Headline "AI-based Bond portfolios" | 29 Oct 2026 | livio-asks | DONE | live 29 Oct | none | Claude |
| R21 | Time-protection rules in CLAUDE.md plus Stop hook | 29 Oct 2026 | livio-asks | DONE | `.claude/hooks/livio_time_check.py` | none | Claude |
| R22 | Never ask Livio things Claude can do; full links; one ask per reply | 02 Nov 2026 | CLAUDE.md | DONE (policy) | Stop hook | not testable from the repo | Claude |
| R23 | Full direct links in every manual step | 18 Oct 2026 | livio-asks | DONE (policy) | CLAUDE.md v4 additions | none | Claude |
| R24 | Legal compliance: operator identity, legal notice, privacy/terms/cookies, model-based wording | 13 Dec 2026 | #594, REL-0040 | DONE | `app/privacy`, legal notice page, privacy backup wording (#622) | Legal wording left RED-free since 04 Dec | Claude |
| R25 | Neon cost programme (database sleeps; fewer reads) | Dec 2026 | #552, #555, #560, #588, #595, #604 | DONE | REL-0011/0012/0024/0034/0041/0048 | none | Claude |
| R26 | Dark mode | 11 Dec 2026 | #593, #613 | DONE | REL-0038, REL-0049 | none | Claude |
| R27 | Admin Download code / Download DB | 28 Dec 2026 | #617 | DONE | REL-0051 | none | Claude |
| R28 | Sign-in lockout survives restart; security hardening | Dec 2026 | #603, #620 | DONE | REL-0047, REL-0056 | none | Claude |
| R29 | Stripe checkout: one customer, one payable checkout, no Link | Dec 2026 | #570, #610, #618 | DONE | REL-0019, 0052, 0054; live-payment test never run (no test key) | none | Claude |
| R30 | Honest example charts, after-tax accrued interest, callable wording | 30 Dec 2026 | #618 | DONE | REL-0054 | none | Claude |
| R31 | Phone layout 320 to 430 px; four languages | Dec 2026 | #582, #601, #602 | DONE | REL-0028, 0045, 0046 | none | Claude |
| R32 | Release register evidence for every deploy | 21 Nov 2026 | release-register.json | PARTIAL | `history` stops at REL-0008 (run 44773529646, 20 Nov); deploys 521 to 563 are missing (F7) | Add rows with real run ids (needs care, docs only) | Claude |
| R33 | Methodology backlog (8 items: hazard curves, recovery by seniority, correlated defaults, issuer groups, early-sale risk, yield-to-worst, USD curve, backtests) | 24 Oct 2026 | methodology-backlog.md | NOT DONE | file lists all 8 as not built | Livio picks order | Livio-only (priority) |

## B. Compliance findings

Ranked by Livio's priorities (his time, then money, then risk). Each has a file path.

**F1 (risk, RED). Owner approval trail is complete but one numbering oddity.** Every REL id from 0001 to 0058 exists except REL-0003. REL-0050 is marked SUPERSEDED. The table is not in id order (REL-0055 first, REL-0053 before REL-0050). Next free id: **REL-0059**. `docs/livio-asks.md` is RED, so no edit made.

**F2 (date rule, 4 places).** English is clean. Non-English output still uses localized month names: `components/Finder.tsx:2003` (`toLocaleString(loc, { day: "numeric", month: "short" })`, no two-digit day), `components/brokers/format.ts:7` (long month names), `components/seo/YieldCalculator.tsx:15` and other `toISOString().slice(0,10)` uses are machine values and fine. This is the open question in `CLAUDE.md` for IT/FR/DE; not changed. The other `toLocaleString` uses found are number formats, not dates.

**F3 (backup rule). Dropbox leftovers.**
- `scripts/dropbox-upload.mjs`: live Dropbox upload code (RED path, `scripts/dropbox-*`). Proposed edit: first line `// OBSOLETE (29 Dec 2026): backups go only to OneDrive, folder "CLAUDE WEEKLY B-UP". Do not use or extend.` Nothing calls it from any workflow (checked: no workflow mentions Dropbox).
- `docs/rebuild-from-zero.md` sections 1, 5 and 6 still describe Dropbox set-up; the file has an "Out of date" banner (line 5). Left as marked obsolete.
- `docs/OPERATIONS.md:23` said "Dropbox copy: switched off on 28/10": reworded in this PR.
- `lib/delegation.test.ts:58` and `docs/delegation/policy.json:63` only classify the path; fine.

**F4 (backup rule). OneDrive folder name only in CLAUDE.md.** `CLAUDE WEEKLY B-UP` is not written in `docs/OPERATIONS.md`; added in this PR. The backup itself is done by the central lm-op-model job, which this repo cannot see (UNVERIFIED).

**F5 (Lenovo rule). Dead non-qwen code.** `scripts/credit-worker/worker.mjs:524-538` still holds BGE-M3 code (`EMBED_MODEL`, `/api/embed` call without `keep_alive`); `embedAvailable()` returns false on its first line so it never runs. Line 715 and 856 print "BGE-M3" text. Risk: low, but one edit of line 529 would wake a second model. Proposed edit (RED path `scripts/credit-worker/**`): delete lines 524-538 and the BGE-M3 report lines, keep keyword retrieval. No other model name found in code; README says "one model pulled".

**F6 (money, Actions cost rule, RED). 29 of 49 workflows have no `concurrency` group:** ai-citations, bands-live-check, bes-tile-live-check, classification-coverage, coherence-live-check, data-coverage, email-check, frontier-live-check, isin-check, landing-snapshot, lighthouse, live-link-check, outliers-live-check, quant-30bands, quant-bands, quant-baseline, quant-compare, quant-frontier30, quant-stability, quant-yield-check, ranking-live-check, rating-check, risk-premium-validation, seo-after-deploy, seo-daily, seo-diff, step-gap-live-check, unclassified-issuers, weekly-email. All are manual-only, so the cost risk is small (a double click runs twice). Proposed edit for each, under `on:`: `concurrency:` / `group: ${{ github.workflow }}-${{ github.ref }}` / `cancel-in-progress: true`. `backup.yml`, `deploy.yml` and `rollback.yml` correctly use `cancel-in-progress: false`. No workflow triggers on push or `claude/**`. Only `data-watch.yml` (daily) and `weekly-monday.yml` have `schedule`.

**F7 (his time, evidence). `docs/release-register.json` `history` ends at run 44773529646 (REL-0008, 20 Nov).** 44 later gated deploys (run numbers 520 to 563, latest 563 on 5a2eecb, success, 30 Dec) are not listed; `releases` is empty. Failed or odd runs to explain: 524, 526, 528 (startup_failure), 534, 535, 545, 548. Not edited here because rows need real run ids and a reviewer; proposal: a docs-only PR that adds them from `gh api repos/1903978-prog/10bonds/actions/workflows/deploy.yml/runs`.

**F8 (owner e-mail rule). Data watch.** `docs/OPERATIONS.md` says the daily data watch "goes red (GitHub e-mails the owner)". That is GitHub's own failure mail, not the app, but it is a second path to his inbox. Options: leave, or proposed edit to `.github/workflows/data-watch.yml` (RED) so it fails quietly and the nightly summary reports it. `lib/ownerEmails.test.ts` only blocks Resend and live-check-alert strings, not GitHub notifications. Livio decides.

**F9 (docs contradict code). Fixed in this PR (`docs/OPERATIONS.md`):** (a) "Every push to `main` runs deploy.yml" was false: deploy is manual only. (b) the schedule paragraph said nightly-live-check has no `workflow_run` trigger; it has one (after a deploy, REL-0031). (c) Dropbox line, F3.

**F10 (CLAUDE.md wording, RED).** The Actions rules still say "one scheduled run per night" for live checks, but `nightly-live-check.yml` has no cron any more (after-deploy and weekly only, REL-0031). Proposed one-line edit: replace "one scheduled run per night plus one run after a successful deploy" with "one run after each successful deploy plus the weekly run at the end of the Monday run". Needs Livio's GO.

## C. Top gaps (his time first, money second, risk third)

1. **His time:** two questions he never answered (weekly e-mail conflict question, About page names), still blocking the weekly e-mail. Answer or drop them.
2. **His time:** the delegation he turned on (DEL-0001) is unused: every release still needs his one-click card. Tell Claude if routine GREEN releases may run as AUTO-*.
3. **His time:** `docs/release-register.json` is 44 deploys behind (F7).
4. **Money:** 29 manual workflows lack a concurrency group (F6); data watch runs daily and can mail him through GitHub (F8).
5. **Risk:** branch protection and environment rules are UNVERIFIED (R06); the shared GitHub account stays a bypass risk.
6. **Risk:** Dropbox upload script still in the repo (F3) and dead second-model code on the Lenovo path (F5).
7. **Risk:** non-English date format (F2) is a standing open question.
