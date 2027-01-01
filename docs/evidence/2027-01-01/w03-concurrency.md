# W03: concurrency groups for workflows (01 Jan 2027)

Release class: RED (`.github/**`). Needs the owner's exact-SHA GO. Not run on GitHub.

29 workflows had no `concurrency` group; each got one. Triggers, steps, secrets and permissions are unchanged.

- `false`: writes production data, commits to the repo, or sends e-mail. A running job is not interrupted (GitHub still replaces an older *pending* run in the same group).
- `true`: checks, reports and studies.
- Called workflows (`seo-daily`, `weekly-email`) use a literal prefix: there `github.workflow` is the caller's name and would collide with the caller's group.

| Workflow | Group | cancel-in-progress |
|---|---|---|
| ai-citations.yml | `${{ github.workflow }}-${{ github.ref }}` | false |
| bands-live-check.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| bes-tile-live-check.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| classification-coverage.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| coherence-live-check.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| data-coverage.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| email-check.yml | `${{ github.workflow }}-${{ github.ref }}` | false |
| frontier-live-check.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| isin-check.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.isins }}` | true |
| landing-snapshot.yml | `${{ github.workflow }}-${{ github.ref }}` | false |
| lighthouse.yml | `${{ github.workflow }}-${{ github.ref }}` | false |
| live-link-check.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.urls }}` | true |
| outliers-live-check.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| quant-30bands.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.baseline_run_id }}-${{ inputs.horizons }}` | true |
| quant-bands.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.baseline_run_id }}` | true |
| quant-baseline.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| quant-compare.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.baseline_run_id }}` | true |
| quant-frontier30.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.baseline_run_id }}-${{ inputs.horizons }}` | true |
| quant-stability.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.baseline_run_id }}` | true |
| quant-yield-check.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.baseline_run_id }}` | true |
| ranking-live-check.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| rating-check.yml | `${{ github.workflow }}-${{ github.ref }}-${{ inputs.duration }}` | true |
| risk-premium-validation.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| seo-after-deploy.yml | `${{ github.workflow }}-${{ github.ref }}` | false |
| seo-daily.yml | `seo-daily-${{ github.ref }}` | false |
| seo-diff.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| step-gap-live-check.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| unclassified-issuers.yml | `${{ github.workflow }}-${{ github.ref }}` | true |
| weekly-email.yml | `weekly-email-${{ github.ref }}` | false |
