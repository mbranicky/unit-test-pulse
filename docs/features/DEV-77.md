# Comparison and rerun refinement

The two rerun controls review different selections: failures and tests that passed after retries. Older captures can lack the command context needed to safely replay either selection. They now show one explanation instead of two ineffective controls. Captures with context show only categories with tests, and the review heading identifies the selected category. Launch still requires an explicit reviewed request.

Comparison follows Cypress Pulse: Earlier run and Current run cards identify the test files first, followed by runner, time, revision and outcomes. The earlier-run picker uses the same cards. Divided change rows show the status transition and open diagnostics from the corresponding source run; current logs have an icon with a tooltip. Only runs from the same project and runner appear as candidates, with captured configuration differences explained.

All has no count badge. Other categories have badges only when their counts are greater than zero. Partial capture counts retain their existing notice.

Design audit: duplicate blocked actions, raw identifiers dominating comparison, repeated diagnostic labels and redundant badges. Direction: restrained test diagnostics using the established Pulse palette and typography; emphasize outcomes and changes through the shared Earlier/Current cards. The repository instructions now require the unslop workflow for UI decisions and Cypress Pulse as the shared reference. Workflow credit: [Unslop by Damir Sokolovsky](https://heydamir.design/unslop), CC BY 4.0.

Validation: 71 unit tests, 209 integration tests and package checks. Component tests cover legacy/available rerun states, distinct category requests, zero/All badges, comparison metadata, paging and source-run links. Separate Paseo desktop checks cover the actual earlier-run picker, earlier diagnostics, current logs, historical rerun notice and wide/compact layouts. Delivered with the 1.2.0 feature release. Report controls also use outlined icon buttons and left-aligned diagnostics, verified with hover/focus feedback, keyboard log toggling and compact wrapping.

![Comparison](../../assets/comparison.png)

![Compact comparison](../../assets/comparison.png)

![Historical rerun explanation](DEV-77-rerun-unavailable.png)

![Category badges](DEV-62-category-counts.png)
