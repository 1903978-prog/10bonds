# Credit research pipeline: audit and fixes (W6, 31 Dec 2026)

Status: code change on branch `claude/w6-credit-pipeline`; NOT released. Worker-file changes also need Livio's GO and a Lenovo update (one double-click, below).

## 1. Why 30 jobs sit in "processing"

- The site claims jobs for the Lenovo in **batches of 30** (`BATCH_SIZE`, `lib/creditWorkerBatch.ts`, Neon cost fix of 11 Dec 2026) and leases the whole batch for **6 hours**. Jobs not yet handed to the worker stay "processing" in the database for the whole batch (about 2 hours of work at ~15 jobs an hour). **30 = exactly one batch**: on 31 Dec the public status page (`/api/credit-worker/status`) showed processing 30, last finished job 162 s earlier, 27 done in the last hour. They are not stale; they are the current batch. Checked read-only: the status page only; the job rows themselves were NOT read (no read-only database access in this session).
- Real holes found and fixed:
  1. A job whose lease ran out on its **last allowed attempt** (attempts >= 5) could never be claimed again and never reached `failJob`: it stayed "processing" for ever. Now every claim first turns such jobs into `failed` with the reason (`failExhaustedLeases`); Admin "retry failed" restarts them.
  2. After a **hard stop of the site** (crash, out of memory; a normal stop already gives jobs back) the batch lived only in memory and the database kept it "processing" until the 6-hour lease ended. Now the first claim of a worker in a new site process gives back what that worker still holds from before the process started (`releaseOrphans`). Safeguards after review: no sweep within 35 s of the start (fly.toml `kill_timeout` is 30 s; an old blue-green process may still hold its batch); the first 2 releases of a job are free, later ones keep its attempt, so a job that kills the site (out of memory) ends up `failed` instead of being handed out forever (the count is stored in `last_error` as `orphan release #n`, no schema change); a job the worker is working on is safe: its heartbeat refreshes `updated_at` in the new process, and the sweep only touches jobs not updated since the start.
- Not changed: lease length (6 h is the Neon cost decision), normal stop behaviour, the claim route, the night guard (00:00-08:00 Bangkok answers 503).

## 2. Throughput

Measured: only the public status numbers (done 27 in the last hour, 263 in 24 h, 10,965 queued, 0 created in 24 h, oldest queued 1,409 h). Per-step durations from `app.credit_research_runs` were **NOT measured here** (no read-only database credential in this session). That table only holds `ms` (the model's answering time), `tokens`, `sources`, `ok`, `error`; collection time is the gap between runs. Run these read-only (all tested on a local database):

```sql
-- model time per finished job (seconds), last 7 days
select count(*) filter (where ok) done, round(avg(ms) filter (where ok)/1000) avg_llm_s,
  round(percentile_cont(0.5) within group (order by ms) filter (where ok)/1000) median_llm_s
from app.credit_research_runs where at > now() - interval '7 days';
-- wall time per job = gap between consecutive finished runs while the worker is busy; collection time = gap minus model time
with d as (select at, lag(at) over (order by at) prev from app.credit_research_runs where ok and at > now() - interval '7 days')
select round(avg(extract(epoch from at - prev)) filter (where at - prev < interval '30 minutes')) avg_gap_s from d;
-- failure reasons (numbers masked), last 7 days
select regexp_replace(error, '[0-9]+', 'N', 'g') reason, count(*) from app.credit_research_runs
where not ok and at > now() - interval '7 days' group by 1 order by 2 desc limit 15;
-- done / failed per day (Bangkok)
select date_trunc('day', at at time zone 'Asia/Bangkok')::date day_bkk, count(*) filter (where ok) done, count(*) filter (where not ok) failed
from app.credit_research_runs where at > now() - interval '14 days' group by 1 order by 1 desc;
```

Changes made (no scheduler, no second model, no lower evidence quality):

| Change | Effect | Where |
|---|---|---|
| Queue order: inside one level (age in 6-hour steps minus priority) the order is now account-viewed, then **most viewed**, then most recently viewed, then oldest. Before, the level was a continuous number, so these tie-breaks were never reached. Aging is unchanged (a P3 job still overtakes a new P0 after about 24 h). | Bonds users actually look at are researched first | `lib/creditResearchDb.ts` claim statements (site) |
| Pages that answered 404/410 are not asked again for 7 days (exact page only, never the host, never the public data APIs; timeouts, blocks and server errors are retried as before). | The 12 investor-relations paths probed for every bond of an issuer: up to ~24 s saved per bond (2 s polite wait each) when the issuer was seen before. An estimate, not a measurement; the model's answering time is probably the larger part | `scripts/credit-worker/worker.mjs` (Lenovo) |
| The worker log now prints one `timings ms:` line per job (collect, figures, extract, publish, total, pages fetched, pages skipped, model ms). | Next time the split is measured, not guessed. Local log only (`%USERPROFILE%\10bonds-worker\logs\worker.log`), no schema change | `worker.mjs` |

Already in place (not changed): issuer website and issuer figures remembered across the issuer's bonds (`KB.domains`, `KB.financials`), unresolvable hosts remembered 24 h, two tries per bond.
Ideas NOT done (need a decision or a schema change): store per-step times on `credit_research_runs` (new columns, AMBER migration); skip bonds whose issuer already failed with "no public sources" within 7 days.
The Lenovo still runs 2026-11-12.2. It needs the update (section 3) before ANY worker-side fix, including PR 606's, takes effect.

## 3. One-click Lenovo update

`scripts/credit-worker/update-worker.bat`: Livio double-clicks it (administrator prompt once). It holds no secret and no worker code; it downloads `update-worker.ps1` and runs it as administrator. That script:
1. downloads `install-service.ps1`, `worker.mjs`, `package.json`, `run-worker.ps1` from `main` of the repository (random address each time, no cached copy);
2. reads the SHA-256 pins from the downloaded installer (the same pins `lib/creditWorkerService.test.ts` checks against the repository files) and **stops, changing nothing,** unless all three files match;
3. runs that installer, which re-checks the pins, keeps the stored encrypted token, swaps the files, registers the task and restarts it;
4. waits up to 3 minutes for `/api/credit-worker/status` to show the new version and prints it. Uses only `qwen3:8b` (the worker's own rule); the script touches no model.

Tested on Linux: the pin regex finds exactly the pins that the repository files hash to; the `.bat` has no secret, no worker code and no model; the script never writes the token, pulls a model or opens Ollama; the pin check comes before the installer runs. **UNVERIFIED on Windows**: the PowerShell and the `.bat` themselves were not run (no Windows machine or PowerShell here): `Start-Process -Verb RunAs`, the elevation window, Tls12, the installer's scheduled-task registration and the 3-minute status wait. First delivery of the `.bat` to the Lenovo is one link (`https://raw.githubusercontent.com/1903978-prog/10bonds/main/scripts/credit-worker/update-worker.bat`, after release), and it only works once the release is on `main`.
Trust note, plainly: **trust is whatever is on `main`**. The SHA-256 pins catch a partial, cached or inconsistent publish; they do NOT protect against a compromised `main` (the installer and its pins come from the same place). Content reaches `main` only through a pull request, CI and Livio's GO; branch protection is UNVERIFIED / NOT APPLIED here. Downloads are staged in `%ProgramData%\10bonds-update` (administrators and SYSTEM only), not the user-writable temp folder; the `.bat` re-starts itself as administrator first and downloads only after that. The `.bat` file itself is trusted as the file Livio double-clicks.

## 4. Why no bond is published: honest table

Counts were **NOT measured** (no read-only database credential in this session). One query gives them exactly:

```sql
select 'IR' part, regexp_replace(r, '[0-9]+(–[0-9]+)?', 'N', 'g') reason, count(distinct a.isin) bonds
from app.bond_credit_analysis a cross join lateral jsonb_array_elements_text(coalesce(a.gate->'ir'->'reasons', '[]'::jsonb)) r
where a.publish_ir is not true group by 1, 2
union all
select 'BR', regexp_replace(r, '[0-9]+(–[0-9]+)?', 'N', 'g'), count(distinct a.isin)
from app.bond_credit_analysis a cross join lateral jsonb_array_elements_text(coalesce(a.gate->'br'->'reasons', '[]'::jsonb)) r
where a.publish_br is not true group by 1, 2 order by 1, 3 desc;
```

| Blocker (gate-v1-2026-11-02) | Bonds | Kind | Notes |
|---|---|---|---|
| Final terms / contractual seniority not found ("Contractual seniority not verified", "Insufficient verified bond data") | not measured | **Data problem** (final terms are on issuer or exchange pages the worker cannot reach or read) and **method** (the final-terms search is keyword based) | The rule itself (seniority must be verified) is Livio's: "Keep rules" |
| Stored IR/BR not reproducible ("Calculation provenance invalid", "cannot be reproduced") | not measured | **Method problem**: rows written by older scoring versions or an old worker; a re-run with the current code recomputes them | Fixed by research with the current worker, i.e. the Lenovo update first |
| IR range wider than 15 | not measured | **Rule Livio decided** (`MAX_RANGE_WIDTH` 15, kept) caused by a **data problem** (few verified parameters give a wide range) | Not changed |
| Issuer type not verified / identity not verified | not measured | **Data problem** (legal name and LEI must be confirmed by an official register; GLEIF match is exact on purpose) and **method** (name matching) | Rule is Livio's: never a loose match |
| No reliable primary source (independent primary / reliable source minimums) | not measured | **Data problem** (issuer sites block the worker, refuse robots.txt, or are unreachable) | Minimum source counts are Livio's rules |

The gate (`lib/creditGate.ts`) was not touched.

## Files
`lib/creditResearchDb.ts`, `lib/creditWorkerBatch.ts`, `scripts/credit-worker/worker.mjs` (version 2026-12-31.1, pins updated in `install-service.ps1`), `scripts/credit-worker/update-worker.bat`, `scripts/credit-worker/update-worker.ps1`, tests in `lib/creditWorkerBatch.test.ts`, `lib/creditWorkerBatch.db.test.ts`, `lib/creditWorkerService.test.ts`.
