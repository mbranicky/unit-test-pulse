# Release notes

## 1.2.2

- Support Paseo app and daemon 0.21.x/0.22.x (`>=0.21.0 <0.23.0`); retire 0.20.x under the two-release-line policy.
- Advance the minimum development SDK to 0.21.0 and verify exact SDKs 0.21.0, 0.21.5, 0.22.0 and 0.22.1 in both Node CI jobs.
- Verify activation, highlighted source views, search focus, live results, reports, output, settings and reload in a separate Paseo 0.22.1 instance. No plugin API migration or interface changes are required; existing screenshot capture versions remain documented.

## 1.2.1

- Match Cypress Pulse’s theme-aware syntax highlighting in full-file and individual test source previews, retaining original copy text, line numbers and bounded plain-text fallbacks.

- Fix stretched and centered actions throughout the panel with content-sized buttons and shared left-aligned, wrapping action rows.
- Group test-detail, source, rerun, batch, history, comparison, log and paging controls; use consistent icons and outlined action buttons while preserving flat tabs and full-width selection cards.
- Keep full-file source navigation tied to the selected retained run, including when a newer run becomes latest; preserve the missing-source fallback.
- Pin the development-only Vite dependency to patched 8.3.7 in both test environments, addressing GHSA-p4f5-76q4-ffq7 without changing runner/SDK majors or runtime dependencies.
- Refresh affected documentation and gallery screenshots using generated fixtures in an isolated Paseo 0.21.5 profile.
- Retain the existing Paseo 0.20.x/0.21.x and runner support ranges. Verify all 57 action call sites, 39 component/viewport/theme combinations, and actual Paseo source, diagnostics, log and comparison views.

## 1.2.0

- Track selected multi-command batches with explicit suite positions, completed/queued work and distinct retries, cancellation and retention gaps.
- Show nonzero Failed, Flaky and Skipped / Todo badges across the full filtered scope; keep All unnumbered.
- Compare compatible retained runs using Cypress Pulse-style Earlier/Current cards, an earlier-run picker, outcome transitions and source-specific details/logs.
- Review failed/flaky, individual-test or file reruns before launching; preserve supported configuration and explain unavailable historical replay context once.
- Navigate failures across pages, inspect active-suite timing and progress quiet periods, and review revision-aware test execution history.
- Consolidate output, diagnostics and single-run/batch report exports in Run details. Make report actions recognizable with icons, outlines, keyboard focus and compact wrapping.
- Align the top-right toolbar with Cypress Pulse using icon-only actions and tooltips. Refresh the visual feature guide and affected screenshots.
- Retain Paseo 0.20.x/0.21.x support and all six runner adapters. Verification covers Node 22/24 CI and a separate macOS Paseo 0.21.5 desktop; Windows and browser-runner modes were not verified in this release batch.

## 1.1.6

- Restore compatibility with Paseo 0.21.2 and advance the two-release support window to 0.20.x/0.21.x (`>=0.20.0 <0.22.0`), retiring 0.19 support.
- Pin the minimum development SDK to 0.20.0 and check exact 0.20.0/0.20.3/0.21.0/0.21.2 contracts in both Node CI jobs.
- Verify separate 0.21.2 daemon and desktop behavior, production packages, source/logs, live/watch results, pagination, search focus and reload while preserving the daily installation.

## 1.1.5

- Support Paseo app and daemon 0.19.x and 0.20.x (`>=0.19.0 <0.21.0`). Paseo 0.18 is no longer supported; use 1.1.4 for 0.18.x.
- Align the development SDK with the 0.19.0 minimum and verify exact 0.19.0/0.19.3/0.20.0/0.20.2 SDKs in CI.
- Type-check against the SDK's own zod copy. Paseo 0.20.1+ pins zod 4.4.3, and comparing schemas across two zod copies exhausted compiler memory. Runtime code, runner behavior, production dependencies and interface design are unchanged.
- Verify a separate signed 0.20.2 app/profile and daemon on macOS: source and the exact archive pass panel rendering, file pagination, search focus, test details/source, settings, logs, history, live/watch results and reload during execution. The daily installation is preserved.

## 1.1.4

- Limit supported Paseo app and daemon versions to 0.18.x and 0.19.x (`>=0.18.0 <0.20.0`). Older release lines are no longer supported; future lines require a compatibility update.
- Align the development SDK with the 0.18.0 minimum, retire older SDK checks and verify exact 0.18.0/0.18.2/0.19.0/0.19.1 SDKs in CI.
- Document the rolling two-release support policy and update installation, skill and release instructions. Runtime code, runner behavior, production dependencies and interface design are unchanged.

## 1.1.3

- Verify Paseo 0.19.0 compatibility while preserving `>=0.16.0`, the exact 0.16.0 development SDK and all previous SDK CI guards.
- Update the bundled WebSocket dependency to ws 8.23.1, fixing GHSA-37g9-w4hg-h9qr. Apply compatible WebSocket backports and cross-spawn 7.1.2 in development tooling without changing framework/SDK pins.
- Prevent isolated helpers from replacing the daily launcher: support an absolute `UNIT_TEST_PULSE_HELPER_DIR` override with separate runtime copies, unchanged defaults and ownership protection.
- Document Paseo 0.19's per-device permission: choose Allow on this device in Settings → Plugins → Unit Test Pulse if app code is blocked. Host status running alone does not grant this permission.
- Verify separate 0.19.0 app/daemon, real runner integrations, live/watch results, logs/source, file pagination, search focus, settings and reload, while preserving daily installation files and settings.

## 1.1.2

- Verify Paseo 0.18.1 compatibility while preserving `>=0.16.0` and the exact 0.16.0 development SDK. No runtime API, dependency, runner or design changes are required.
- Add the exact 0.18.1 SDK guard to both existing Node CI jobs while retaining previous SDK checks.
- Verify a separate signed 0.18.1 app/profile and daemon: panel rendering, file pagination, search focus, test details/source, settings, live/watch results, logs/history and reload during execution. Preserve the daily installation and release desktop access immediately after verification.

## 1.1.1

- Verify compatibility with Paseo 0.17.1 while preserving the `>=0.16.0` requirement and exact 0.16.0 development SDK. No runtime API, dependency or runner changes are required.
- Add an exact 0.17.1 SDK check to both existing Node CI jobs, retaining previous SDK guards.
- Verify a separate signed 0.17.1 desktop app/profile and daemon: populated panel, file pagination, search focus, test details/source, settings, logs, history, live results, native watch cycles and reload during execution. Preserve the daily installation and its stopped state.

## 1.1.0

- Start the Paseo 0.16+ release line with a `>=0.16.0` app/daemon requirement and exact 0.16.0 development SDK. Use Unit Test Pulse 1.0.4 for Paseo 0.11.2 through 0.15.x.
- Add a minimum 0.16.0 SDK CI gate while retaining legacy SDK compile guards and both Node checks. Runtime helper dependencies and runner behavior remain unchanged.
- Verify a separate signed 0.16.0 desktop app/profile and daemon: panel rendering, 25-file pagination, test details/source, search focus, settings, live results, watch cycles, logs, history and reload. The normal Paseo installation is preserved.


## 1.0.4

- Restore installation on Paseo 0.15 with the verified `>=0.11.2 <0.16.0` app/daemon range. No client/server API adaptations or runner changes are required.
- Add exact Paseo 0.15.0 SDK verification to CI, retaining the locked 0.12.0 development SDK, minimum 0.11.2 and previous 0.13/0.14 checks.
- Verify isolated 0.15.0 activation, failures, pagination, source previews, logs, history and reload, plus the installed macOS app panel.

## 1.0.3

- Add the violet Signal icon to the plugin manifest, with the editable SVG and 512 × 512 PNG included in the package for directory listings.
- Move run status from the top toolbar to a pill above the agent prompt. Use a static status icon, append after existing pills, update in place and remove stale registrations.
- Fix Previous/Next navigation in the test-file list. Show up to 25 matching files per page, independently of suite sizes; keep focused-file details at 200 tests per page. Reset pagination when filters, search or the selected run change, and retain zero-test import failures.
- Add six composer-pill regression cases and ten pagination cases, bringing integration/component coverage to 162 cases alongside 35 unit tests.

Runner support and the verified Paseo compatibility range remain unchanged: `>=0.11.2 <0.15.0`.

## 1.0.2

- Restore installation on Paseo 0.14 with a verified `>=0.11.2 <0.15.0` compatibility range. Retain the locked 0.12.0 development SDK, minimum 0.11.2 checks and previous 0.13 SDK checks; add exact 0.14.0 SDK verification to CI.
- Verify isolated 0.14.0 daemon activation, live results, failure diagnostics, source previews, logs, search, persistent history, skill links and reload during execution. Verify panel rendering and command registration in the installed 0.14.0 macOS app.
- Collapse healthy queued, running and completed test files by default. Expand files when failures or file errors arrive, collapse on recovery, and preserve manual toggles between failure transitions. Add 13 React component regression cases, including large-suite pages with unloaded test details.

## 1.0.1

- Restore installation on Paseo 0.13 with a verified `>=0.11.2 <0.14.0` compatibility range. Preserve the locked 0.12.0 development SDK and 0.11.2 minimum checks; add exact 0.13.1 and 0.13.2 SDK checks to CI.
- Verify isolated 0.13.1/0.13.2 daemon activation, reload during execution, live results, diagnostics, source, logs, search, history and skill links; verify the populated panel in the installed Paseo 0.13.1 macOS app.
- Add manual GitHub Actions publication from the exact tested GitHub Release archive, with npm trusted publishing and verification gates.

- Clarify the local helper copy and launcher locations in the plugin listing overview.
- Document all three agent skill-link folders and the protection of existing files owned by other installations, following registry review feedback.

Runner integrations and runtime behavior are unchanged.

## 1.0.0

First stable release of Unit Test Pulse for Paseo.

- Monitor Vitest 4/5, Jest 30, Mocha 11/12, Bun 1.4.x from 1.4.3, Jasmine 6/7, and Node.js 22.18+/24 built-in tests through a shared file/test dashboard.
- Inspect live progress, assertion failures, available expected/actual values and stack traces, current per-test source declarations, full-file previews, and captured logs. Copy run/test reports and paged output for debugging.
- Keep independent commands and native watch cycles separate, with idle states, history, status filters, search, and a workspace header indicator. Jasmine uses one-shot runs.
- Preserve runner configuration, loaders, preloads, existing reporters and native exit behavior. Supported retries distinguish flaky passes; pending, skipped, todo, cancellation and incomplete collection remain explicit.
- Fix Jest clean-run status by waiting for finalized aggregate success, including coverage, snapshots and custom-reporter failures. Keep retry results under their original identities; defer ambiguous generated-name retry updates until the final file report.
- Fix CLI entry detection through npm executable symlinks and canonical temporary paths so installed commands actually run.
- Omit removed worktrees and files disappearing during history cleanup without repeated read warnings. Unexpected errors and damaged records still produce notices.
- Include native and monitored demo projects for all six adapters, with passing pricing suites and intentional cart failures. CI covers both supported Node lines, unit/integration tests, and the production package.
- Prepare npm identity `paseo-unit-test-pulse`, a published dependency shrinkwrap, a source manifest with locked Git preparation, production archive verification, installation guidance, and an optional agent skill.

Paseo app and daemon compatibility: `>=0.11.2 <0.13.0`. Desktop behavior has been checked on macOS; Ubuntu CI checks the helper. Windows, Linux desktop and native mobile clients, browser test mode, and complex multi-project configurations require further verification.

Console ownership follows runner-provided identities. Vitest can attribute records to tests; Jest and Node can provide file-scoped records. Mocha and Bun process output remains run-scoped. Jasmine provides test-owned debug logs for failing specs and pending reasons. Bun lifecycle errors have no test identity, and some assertion errors carry no stack frames. Bun parallel workers, hot reload and competing inspector sessions are unavailable in this adapter.

Capture and retention policies remain fixed. Advanced historical comparisons, configurable retention, report imports, failure grouping and coverage dashboards are outside this release. See README for precise capture limits and adapter restrictions. Stored text can include secrets; an agent reading it can send it to its configured provider.
