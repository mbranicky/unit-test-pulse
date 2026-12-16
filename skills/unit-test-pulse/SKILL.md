---
name: unit-test-pulse
description: Run and inspect Vitest, Jest, Mocha, Bun, Jasmine, and Node.js built-in unit tests with live progress, stack traces, and logs in the Unit Test Pulse Paseo panel. Use when the user asks to use Unit Test Pulse or monitor JavaScript/TypeScript unit tests through the plugin.
---

# Unit Test Pulse

Use the helper installed by the Paseo plugin:

These commands use the default launcher. If the daemon operator sets `UNIT_TEST_PULSE_HELPER_DIR`, use its `cli.mjs` launcher or the helper path reported by the panel instead.

```sh
node ~/.local/share/unit-test-pulse/cli.mjs doctor --project /absolute/project/path
node ~/.local/share/unit-test-pulse/cli.mjs run --project /absolute/project/path --runner vitest -- --testNamePattern 'example'
node ~/.local/share/unit-test-pulse/cli.mjs run --project /absolute/project/path --runner jest -- --runInBand
node ~/.local/share/unit-test-pulse/cli.mjs run --project /absolute/project/path --runner mocha -- --grep 'example'
node ~/.local/share/unit-test-pulse/cli.mjs run --project /absolute/project/path --runner bun -- --test-name-pattern 'example'
node ~/.local/share/unit-test-pulse/cli.mjs run --project /absolute/project/path --runner jasmine -- --filter=example
node ~/.local/share/unit-test-pulse/cli.mjs run --project /absolute/project/path --runner node -- --test-name-pattern 'example' tests/example.test.mjs
```

Inspect package scripts and configuration first. Preserve the project's normal environment, loaders, startup tasks, and test selection. This helper launches the installed Vitest/Jest/Mocha/Jasmine runner directly, an explicitly selected Bun executable, or its own Node.js executable for built-in tests; it does not execute package-script prerequisites. Do not substitute it for a script with required setup until that setup is retained. Do not edit test configuration or install runner dependencies merely to enable monitoring.

Use `--workspace /absolute/workspace` when the test project is nested inside the Paseo workspace. Add helper `--watch` before `--` only when the user requests an ongoing watcher. Use a terminal or supervised process for a watcher and stop it when the task is finished. Never imply an idle watcher means tests are still executing.

Arguments after `--` are native runner arguments. For alternate configurations, pass `--config path` after `--` (`--config=path` for Jasmine). Version 1.2.0 targets Vitest 4.x/5.x, Jest 30.x, Mocha 11.x/12.x, Bun 1.4.x from 1.4.3, Jasmine 6.x/7.x, and the Node.js 22.18+/24 built-in test runner; tested versions are recorded in the README. Use `--runner node` for `node --test` suites, including `node:test`, `node:assert/strict`, and other assertions inside Node tests. Node options must precede file paths; do not pass the `node` executable or package-script name after `--`. Preserve `--import` / `--require` loaders and any `NODE_OPTIONS`; native reporters and destinations are retained. TypeScript support comes from the Node runtime or the project's loader. No test-framework package is needed. A Node watch cycle contains only re-executed files, and ordered reporting may delay later concurrent results. Other independent runners require a future adapter. Already running uninstrumented commands cannot be attached.

For Mocha, preserve native CLI options, `.mocharc` / package configuration, existing reporter settings, preloads, and loaders. Use `--runner mocha`; use helper `--watch` for a watcher (native `--watch` / `-w` also enables it). Otherwise the helper selects one-shot mode. Parallel results are buffered until file completion. Pending and skipped declarations both appear as skipped. Process output is run-scoped; use Run details → Output or unfiltered `logs`, not per-test logs, to inspect it. Source previews use unambiguous title paths because Mocha supplies no declaration locations. Dry runs are not executed verification.

For Bun, explicitly select `--runner bun`. `doctor` searches the project-local executable and PATH; `UNIT_TEST_PULSE_BUN_BIN=/absolute/path/to/bun` selects another existing runtime. Preserve bunfig configuration, `.env` files, preloads, test filters, reporter destinations, and startup prerequisites. Do not install Bun or change project files merely to monitor tests. Use helper `--watch` or native `--watch` for a watcher. `--parallel`, `--hot`, inspector flags and `BUN_INSPECT*` settings are rejected: Bun parallel workers do not expose the required events, and monitoring owns a private loopback inspector. Concurrent tests within one process are supported. All console/error diagnostics are run-scoped, including diffs and available stack frames; use unfiltered `logs` / Run details → Output, not a guessed test owner. Test details retain status and source previews, with an explanation when error attribution is unavailable. Some Bun assertion errors carry no stack frames. Missing results are incomplete capture, never successful verification.

For Jasmine, use `--runner jasmine`. Preserve configuration, helpers, custom reporters, randomization, seeds, loaders, environment and startup tasks. Pass native options using Jasmine syntax such as `--config=path`, `--filter=example`, `--require=module`, and `--parallel=2`. Parallel mode requires native-valid configuration: randomization enabled and no fixed seed. Jasmine has no native watcher; do not pass helper/native `--watch`. Run repeated one-shot commands when requested. Assertion messages/stacks, suite/global errors and incomplete notices are captured. Pending/excluded/not-applicable results appear as skipped, with native status retained. Ordinary console output is run-scoped; only explicitly owned debug logs and pending reasons are attached to tests. Source previews support globals and `jasmine-core` aliases, with full-file fallback for ambiguous/generated declarations. Native declaration filenames can depend on existing wrapper stack-frame settings. No retries are inferred. Check the native exit code and incomplete notices: focused runs can contain passes and still be incomplete.

The helper prints an explicit run ID for each cycle. Read the matching result rather than guessing which concurrent run is latest:

```sh
node ~/.local/share/unit-test-pulse/cli.mjs show --project /absolute/project/path --run-id ID
node ~/.local/share/unit-test-pulse/cli.mjs logs --project /absolute/project/path --run-id ID
node ~/.local/share/unit-test-pulse/cli.mjs logs --project /absolute/project/path --run-id ID --test-id TEST_ID
```

Log reads return a page and `next` cursor. Pass `--cursor N` for the next page; `--search TEXT` filters captured output. `show` includes full captured diagnostics, counts, completeness notices, exit code, and signal. Copy only the context needed to explain a failure. Logs may contain secrets. Reading results into an agent conversation can send their contents to the configured provider; include only relevant diagnostic text.

Per-test console attribution is available only when the runner supplies a test identity. Jest console buffers are file-scoped and may arrive at file completion; Node output and diagnostics are file-scoped when the runner supplies file identity; unassigned stdout/stderr belongs to the run. Empty scoped logs are not proof that no output was produced. Intermediate retry failures may be unavailable even when a final retry count is known. Jest uses finalized aggregate success, including reporter/coverage/snapshot failures. Ambiguous retry updates for generated duplicate names may arrive only with the file-completion report.

A failed, interrupted, empty, or error run is not successful verification. Check final process exit and capture/collection notices as well as test counts. No-test or skip/todo-only runs must be reported explicitly. Preserve the helper's actual exit code.

Paseo app and daemon compatibility: `>=0.20.0 <0.22.0` (0.20.x/0.21.x only). Older release lines are unsupported. Compatibility updates maintain the latest two stable minor lines while Paseo is 0.x, then the latest two major lines from 1.0.

If Paseo asks Allow plugin in this app?, choose Allow for Unit Test Pulse. App permission can be managed in Settings → Plugins → Unit Test Pulse. Host status `running` does not imply this app permission has been granted.


## Explicit batches across commands

Before running a selected set of suite files separately, write a JSON plan outside the monitored source: `{"name":"Selected suites","projectTotal":500,"suites":[{"id":"cart","file":"tests/cart.test.ts"}]}`. Paths resolve from the project. Each planned file and ID must be unique. `projectTotal` is optional; omit it if unknown. Use `"totalKnown":false` for an explicitly incomplete plan; the panel then shows an unknown denominator. Never invent a total from timing or agent intent.

Register with `unit-test-pulse batch-create --project PATH --workspace WORKSPACE --plan-file PLAN.json`, retain the returned batch ID, then add `--batch-id ID --batch-suite SUITE_ID` before `--` on every participating `run` command. Pass the original native file selector after `--` so that command actually runs the intended file. Adapters keep their original native arguments and exit codes. Repeat the same suite ID for retries; use a different batch ID for unrelated work. Existing unbatched/watch commands remain supported.

`batch-show --project PATH --workspace WORKSPACE --batch-id ID` reads progress. `batch-cancel` with those options marks remaining planned work not-run and rejects new batch attempts; it does not kill a runner. Stop the runner through its owning process before cancelling the plan if necessary. Idle gaps remain waiting; incomplete or missing telemetry never counts as a successful suite. The panel links each captured attempt to its original run, where source and logs remain available. Retention-expired results are incomplete, not queued or passed.

## Reviewed reruns

The panel can review and launch failed/flaky selections, or a specific test/file from its details. Review the project, native configuration, selected count and exact-test/file scope before launch. Unsupported exact Node/duplicate-title selection requires a separate explicit entire-file review. Do not silently broaden a requested selection. Historical runs without safely captured replay context or with unsupported native options cannot be relaunched through this action.

Reruns use the current daemon environment and current configuration files; environment secrets are never persisted. Supported original Node startup options, runner configuration, loaders/preloads and reporters are retained. The source result remains intact and each new run links to its immediate source. Cancelling a rerun stops only plugin-owned work. A completed execution with nonzero native exits means failures were captured, not that tests passed.

For an explicitly authorized manual rerun, helper `run --rerun-of SOURCE_RUN_ID` links the result to its source. Preserve the project's actual startup/configuration and native selectors. Do not copy batch membership onto a targeted rerun: a partial result must not replace the original batch's complete suite result.

## Active run timing

The panel shows observed suite elapsed time and the last captured test/file progress. After 90 seconds without progress, inspect captured logs/source before deciding how to proceed. Ordinary output does not reset that timer; quiet alone does not mean hung or failed. Watch-mode idle periods and unavailable connections are separate states. Cancel only work owned by the plugin or the process you launched; never infer a PID from timestamps.

## Comparable execution history

Test details can show retained history with clean-pass/retry-pass/failure counts per execution. Keep command/configuration and test identities scoped. Known clean revision cohorts remain separate; a fix across commits is not evidence of flakiness. Dirty/unknown/changed revisions and ambiguous duplicate identities do not establish same-revision intermittent behavior. Retention and excluded/incomplete captures limit what the history can prove; preserve the current run's actual status.

## Batch reports and handoff

Review Batch report for the explicit selected plan, or Run details → Report & export for one execution. Completion and verification are separate: a completed report can still contain failures or nonzero native exits. Counts cover the full selection, use the latest suite attempt, and keep test retries separate from suite attempts. Partial, cancelled, expired or incomplete results never establish success.

Copy Markdown/JSON or save a new report into an explicitly chosen workspace-relative host folder. Reveal the saved file in Files and use Paseo's Download action for a device copy. Exports never share automatically. Logs are opt-in, may contain sensitive data, and retain captured ownership/limits; concise diagnostics and output omission markers are not a complete log dump. Do not copy reports into another agent conversation or external service without authorization.
