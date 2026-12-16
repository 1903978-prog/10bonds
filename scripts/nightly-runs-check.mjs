#!/usr/bin/env node
// Scheduled nightly jobs listed below must have run and passed (10B-0008; the list is empty now: backup and link check are no longer scheduled). Run by the nightly live check,
// so any failure reaches the owner in its ONE summary e-mail; backup.yml no longer e-mails by itself.
// Needs GH_TOKEN (actions: read), GITHUB_REPOSITORY. Exit 1 = a nightly job failed, did not run, or could not be read.
export const NIGHTLY = [
  // backup.yml has no schedule since 16 Dec 2026 (Livio's policy: Monday only, OneDrive only, central lm-op-model backup): looking for its scheduled runs would fail every night.
  // The nightly link check has no schedule since 02 Dec 2026 (manual only): looking for its scheduled runs failed every night with "last run is N h old" / "last run failure" from 22 Nov.
];
export const MAX_AGE_HOURS = 26;

/** Problem text for one workflow's recent scheduled runs (newest first), or null when the last one passed recently. */
export function judgeRuns(label, runs, now = Date.now()) {
  // A run still going after 30 min (slow or hung; both normally finish well before 03:10 UTC) is a problem, not a reason to judge the night before (review 13 Nov).
  const newest = (runs ?? [])[0];
  if (newest && newest.status !== "completed" && !((now - Date.parse(newest.created_at)) / 3_600_000 < 0.5)) return `${label}: tonight's run is still ${newest.status} after more than 30 min (${newest.html_url})`;
  const done = (runs ?? []).filter((r) => r.status === "completed");
  if (!done.length) return `${label}: no completed scheduled run found`;
  const last = done[0];
  const ageH = (now - Date.parse(last.created_at)) / 3_600_000;
  if (!(ageH <= MAX_AGE_HOURS)) return `${label}: last run is ${Math.round(ageH)} h old (more than ${MAX_AGE_HOURS} h)`;
  if (last.conclusion !== "success") return `${label}: last run ${last.conclusion} (${last.html_url})`;
  return null;
}

if (process.argv[1]?.endsWith("nightly-runs-check.mjs")) {
  const api = process.env.GITHUB_API_URL ?? "https://api.github.com", repo = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN;
  const problems = [];
  for (const w of NIGHTLY) {
    try {
      const r = await fetch(`${api}/repos/${repo}/actions/workflows/${w.file}/runs?event=schedule&per_page=5`, {
        headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const p = judgeRuns(w.label, (await r.json()).workflow_runs);
      if (p) problems.push(p); else console.log(`${w.label}: OK`);
    } catch (e) { problems.push(`${w.label}: could not be read (${e.message})`); }
  }
  if (problems.length) { console.error("NIGHTLY JOBS FAILED: " + problems.join("; ")); process.exit(1); }
}
