# Compact run toolbar

Recent runs stays on the left. Compare runs, Run details, Settings, Agent setup and Refresh runs sit together on the right as icons with accessible names and hover/keyboard-focus tooltips, matching Cypress Pulse. The group moves together when the panel is too narrow.

Compare runs opens a dialog with the existing baseline picker, complete counts and diagnostic/log links. Run details replaces the former Run output, Run report and Export run report buttons with one dialog: Output preserves log filtering, Diagnostics preserves captured run diagnostics and copying, and Report & export preserves summaries, Markdown/JSON copying and explicit save/download actions. Batch reports remain available with their selected batch.

Opening either toolbar dialog pins its source run while preserving the current file/test page. A newer watch cycle cannot silently replace an open dialog. Closed output/diagnostic tabs do not retain active log polling.

Verified with functional tooltip hover/focus, keyboard activation, comparison paging/links, all run-detail tabs, diagnostic copy errors and retained run/page tests. Real separate Paseo desktop checks cover wide/compact dark layouts, output-search focus and a synthetic JSON export. No version bump or publication.

![Compact toolbar](../../assets/failure.png)

![Run details](../../assets/run-report.png)

![Comparison dialog](../../assets/comparison.png)

![Narrow panel](DEV-76-toolbar-compact.png)
