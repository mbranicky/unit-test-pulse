# Unit Test Pulse 1.2.0 feature guide

Features introduced in **1.2.0**, with interface screenshots refreshed for **1.2.1**. Features were delivered through reviewed PRs and verified using a separate Paseo 0.21.5 daemon and desktop profile with generated fixtures. The report controls were refined together during maintainer review.

## Category count badges — DEV-62

Failed, Flaky and Skipped / Todo show nonzero full scoped counts across file pages; All has no badge. Retry passes count once as flaky, and partial captures show a completeness marker.

[PR #19](https://github.com/mbranicky/unit-test-pulse/pull/19) · [Behavior and checks](docs/features/DEV-62.md)

![Category badges](docs/features/DEV-62-category-counts.png)

## Explicit multi-command batches — DEV-60

Register a selected file plan and associate each independent command with its batch/suite identity. See the current suite's position, completed/queued work and the project total where known. Concurrent work, retries, cancellation and retention gaps remain distinct.

[PR #20](https://github.com/mbranicky/unit-test-pulse/pull/20) · [Behavior and checks](docs/features/DEV-60.md)

![Selected batch progress](docs/features/DEV-60-batch-progress.png)

## Run comparison — DEV-69

Compare compatible captured configurations to find new/persistent failures, clean fixes and retry recoveries. Choose a baseline and open diagnostics; ambiguous identities and incomplete captures are excluded explicitly.

[PR #21](https://github.com/mbranicky/unit-test-pulse/pull/21) · [Behavior and checks](docs/features/DEV-69.md)

![Run comparison](assets/comparison.png)

## Reviewed targeted reruns — DEV-70

Review failed/flaky selections or an individual test/file before launching. Preserve supported native configuration, keep source results immutable, follow parent-run links and cancel plugin-owned work. Unsupported exact selections require an explicit file fallback; unsafe replay contexts explain why they cannot launch.

[PR #22](https://github.com/mbranicky/unit-test-pulse/pull/22) · [Behavior and checks](docs/features/DEV-70.md)

![Targeted rerun review](docs/features/DEV-70-targeted-rerun.png)

## Failure navigation — DEV-71

Previous/Next failure traverse full scoped results beyond file/test pages, expand the precise target and open diagnostics. File/startup errors remain identifiable; normal browsing restores manual expansion. Late responses cannot overwrite a newer target or reopen a closed dialog.

[PR #23](https://github.com/mbranicky/unit-test-pulse/pull/23) · [Behavior and checks](docs/features/DEV-71.md)

![Failure navigation](docs/features/DEV-71-failure-navigation.png)

## Active suite timing — DEV-72

See observed suite elapsed time and time since captured test progress. A documented 90-second quiet notice suggests investigation without declaring a hang or failure. Ordinary logs do not reset progress; watch idle, disconnected and stopped states remain separate.

[PR #24](https://github.com/mbranicky/unit-test-pulse/pull/24) · [Behavior and checks](docs/features/DEV-72.md)

![Activity timing](docs/features/DEV-72-activity-timing.png)

## Revision-aware test history — DEV-73

Test details show clean passes, passes after retries and failures per comparable execution, with source-run links. Known clean revisions form separate cohorts; a fix across commits is not labeled same-revision intermittency. Dirty/unknown revisions and ambiguous or incomplete captures are explicit.

[PR #25](https://github.com/mbranicky/unit-test-pulse/pull/25) · [Behavior and checks](docs/features/DEV-73.md)

![Test execution history](docs/features/DEV-73-test-history.png)

## Full batch reports — DEV-74

Review the complete selected batch or a single run, copy Markdown/JSON and save/download reports explicitly. Completion and verification, suite/test/retry units, wall and summed durations stay separate. Source diagnostics are linked; logs are opt-in and truncation/retention limits are visible.

[PR #26](https://github.com/mbranicky/unit-test-pulse/pull/26) · [Behavior and checks](docs/features/DEV-74.md)

![Batch report](docs/features/DEV-74-batch-report.png)

## Toolbar refinement — DEV-76

The top-right toolbar now matches Cypress Pulse: Compare, Run details, Settings, Agent setup and Refresh use icons with hover/focus tooltips. One Run details dialog combines output, diagnostics and report/export actions. Opening a dialog preserves its source run and current page.

[Behavior and checks](docs/features/DEV-76.md)

![Compact run toolbar](assets/failure.png)

![Consolidated run details](assets/run-report.png)

## Comparison and rerun refinement — DEV-77

Comparison now follows Cypress Pulse with identifiable Earlier/Current cards and source-specific details. Historical captures without replay context show one explanation; available reruns show only relevant categories. All and zero-count categories have no badges.

[Behavior and checks](docs/features/DEV-77.md)

![Comparison cards](assets/comparison.png)

## Report controls review

Report actions use consistent icons, subtle outlines, hover/pressed feedback and keyboard focus. Source diagnostics and the Markdown preview toggle remain left-aligned, and controls wrap within compact panels.

![Report controls](assets/run-report.png)

## Validation

Each feature has its own PR, local typecheck/unit and real-runner/component tests, package checks and Node 22/24 CI. Adapter coverage includes Vitest 4/5, Jest, Mocha 11/12, Bun, Jasmine 6/7 and Node built-in tests. Private desktop checks cover the actual actions and each screenshot; targeted compact/dark checks supplement desktop previews. Windows validation was not performed in this development batch.

The release procedure verifies the complete package before tagging, requires green CI on the exact merged commit and publishes the checked archive through GitHub Actions. GitHub release assets include the npm archive and SHA256SUMS.
