# Comparable test history

Open Test details → Show test history to inspect retained execution outcomes and follow any execution to its diagnostics/source. Clean passes, passes after retries and failures have an explicit per-execution denominator; retry attempts do not add executions. History never changes the current result or its category.

History matches captured project, runner/version, command/configuration and test declaration identity. Distinct runner projects and duplicate declarations stay separate; ambiguous identities and unavailable captures receive explicit reasons. Skipped/todo/cancelled tests and incomplete/interrupted executions are excluded. Results cover the selected execution and earlier retained runs, with full cohort counts across history pages.

Known clean revisions are grouped separately. A failure followed by a fix on another commit is not labeled intermittent; only a verified same-revision cohort with both pass and fail executions receives a mixed-outcome notice. Dirty, changed, unknown and older unverified revisions remain explicitly labeled. Watch cycles refresh context, and completion checks revision/configuration again. This is captured context, not a guarantee of identical environment or proof of long-term reliability.

Verified with model identity/cohort/exclusion tests, real Vitest fail/retry/pass executions at one clean revision followed by a separate fix commit, native Node watch revision changes, functional history paging/errors and cross-run diagnostics links. Private Paseo desktop screenshot uses synthetic fixtures only.

![Test history](DEV-73-test-history.png)
