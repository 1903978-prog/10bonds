# W10: multi-step writes without a transaction (01 Jan 2027)

Method: TypeScript-AST scan of `lib/`, `app/`, `scripts/` for functions with 2+ writes, then reading the candidates. Production data not inspected.

## Fixed (10B-W0101-10)
| Function | Was | Risk | Fix |
|---|---|---|---|
| accounts.eraseActivity | events and search counts deleted separately | partial erasure (privacy) | one transaction |
| accounts.forgetVisitor | events and visitor deleted separately | partial write | one transaction |
| riskPremium/store createDraft, updateDraft, deleteDraft, deactivateActive, setWeight, setOutlierSd, saveSpreadMatrix, saveCoherencePolicy, resetCoherencePolicy, saveRiskParams, addReview | change, then audit row | change without audit trail | one transaction |
| riskPremium/store saveCoherencePolicy | read version, then write | lost update (same version twice) | advisory transaction lock, read inside it |
| riskPremium/store activateVersion | archived the active curve even if the draft was gone | no active curve | row count checked, rollback |
| creditResearchDb.failJob | read lease, update, log run | overwrites another worker's new lease; partial write | row lock + transaction |
| creditResearchDb.reevaluateAll | bulk update from an earlier read | lost update: overwrites a human validation made meanwhile | `and human_validated_at is null` |
| gptRatingsDb.saveBondsRun | run history, then table cells | partial write | one transaction |
| seo/store.setKeywordMetrics | keyword figures, then history | partial write | one transaction |
| frontierStore saveFrontier, saveSlider; riskBandsStore.saveStoredBands | delete old list, then insert new | failed insert leaves no fallback list | one transaction |
| sliderSnapshot.applyBes | three updates on a published snapshot | new scores beside old averages | one transaction per snapshot |

## Already safe
accounts.redeemTrialCode, deleteUser; unconfirmedPurge; bestTable; bondCodes; bondImportDb; sliderSnapshot publish; riskPremium recordRun; netSpread, bes, bundCurve, usTreasury imports; planFeatures; seo saveGuide, saveAssessment; creditResearch completeJob; twoFactor (conditional single updates); replacePassword (conditional update).

## Not changed (low risk)
- accounts.touchVisitor: two first events at once can miss one visit count.
- recordPrices, recordYields, seo/daily save, seo saveBacklinks, brokers seed: idempotent upserts, a re-run repairs them.
- Start-up one-off migrations (accounts, seo/store, shortlistDb): a marker is written before the data steps, so a crash between them would skip the rest. The markers are dated Oct 2026; new one-off steps should put marker and data in one transaction.
- save + markStale (seo): only a score refresh is delayed.
- signup route (createUser, then redeemTrialCode), features route (matrix, then free limits): separate actions, visible and retryable.
- sliderSnapshot.buildSnapshot "is one running" check: two builds can start; publishing is still atomic.
- recordRun: concurrent identical run raises a unique error.

## Open (not a transaction problem)
- outreach.sendOne: two quick Send presses can e-mail a firm twice (status is read, then sent). Needs a claim state; not changed (e-mail path).

## Test
`lib/w10Transactions.db.test.ts` (local disposable Postgres 16): a trigger fails the second write and the first is rolled back; two concurrent policy saves get versions 1 and 2. The other functions are covered by the existing suites, not by new failure-injection tests.
