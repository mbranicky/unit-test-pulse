# Explicit batch progress

Register a selected set of suite files with the helper's `batch-create` command, then attach separate `run` commands using the returned batch ID and a stable planned suite ID. The panel preserves progress between commands and after reload, without grouping unrelated runs by timing.

Sequential work shows the current planned position, completed count and queued work. Concurrent work shows aggregate active suites. Passed, failed, skipped, interrupted, incomplete and not-run states remain distinct; rerunning a suite replaces its current attempt without inflating the selected total. Unknown plans have no invented denominator. Cancelling a plan stops new associations and marks queued items not-run; it does not kill a runner process.

Inspect batch suites opens captured source runs with their existing logs/details. Retention-expired attempt references remain incomplete. Agent instructions document plan registration and native selectors. No monitored project configuration is changed.

Verified: 50 independent Node helper commands, repeat attempts through all six adapters, 23-of-50 real private Paseo desktop state, waiting gaps, suite inspection, compact dark layout, and unit/component coverage for concurrency, cancellation, incomplete capture and retention.

![Suite 23 of 50 in private Paseo](DEV-60-batch-progress.png)
