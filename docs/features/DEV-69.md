# Compare retained runs

Open Compare runs in the top-right toolbar to inspect newly failing tests, persistent failures, clean fixes and passes after retry. The default baseline is a previous complete run with the same captured project, runner/version, invocation/configuration and selection fingerprint. Earlier run and Current run cards identify the test files and captured metadata. Use Change earlier run to choose another retained baseline from the same project and runner, or see why its scope is incompatible.

Counts cover the full comparison; change rows are paged separately and link to existing source/diagnostics and logs. Missing, skipped, todo, cancelled, incomplete and ambiguous duplicate identities are excluded with reasons. Changes of revision are allowed and displayed; current results and stored history are never rewritten.

New executions capture available branch/commit/dirty metadata and a command/configuration fingerprint. Comparison context uses fingerprints rather than raw invocation arguments. Rerun metadata separately retains understood configuration switches; secret environment values are not stored. This establishes only the captured command/configuration scope, not equivalence of unrecorded environment or external dependencies. Historical runs without context, expired history and partial captures receive explicit explanations. Duplicate-title matches require unique declaration locations. Retention remains limited.

Verified with real successive Vitest executions, all four transitions, configuration/selection/identity exclusions, 125-change UI pagination, baseline selection and actionable diagnostics/log links. The screenshot uses generated fixtures in the separate Paseo instance.

![Run comparison](../../assets/comparison.png)
