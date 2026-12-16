# Complete-scope reports and exports

Batch report reviews the explicit selected plan, independently of displayed file pages, expanded cards, search or category tabs. Run details → Report & export works for a single execution without inventing a batch. Reports distinguish completion from verification, so a fully captured failed run is never described as passing.

The summary separates planned/completed/queued/interrupted/incomplete/not-run suites, captured test outcomes, suite attempts and test retries. Only the latest attempt for each planned suite contributes outcomes. Branch/commit/configuration metadata and the entire planned selection remain available in Markdown/JSON. Wall time includes waiting between commands; summed known native suite durations and missing timings are separate. Overlapping command execution is labeled.

Failures/flaky results link to the original diagnostics. Reports cap concise diagnostics at 100 entries and 2,000 characters per entry with explicit omission markers. Captured logs are omitted by default; opt-in output retains runner ownership, labels unassigned process output, and is bounded to the first 100 records per source run and a 20,000-character output budget. Capture limits and unavailable results remain visible.

Copy Markdown/JSON awaits clipboard success. Save Markdown/JSON on host writes a new file to an explicitly entered workspace-relative folder; it does not overwrite existing reports or follow symlink destinations. Show export in Files reveals the saved file, where Paseo's Download action transfers it to the current device. This uses supported cross-platform APIs; it does not open a public URL or share externally. Saving within a Git worktree can create untracked files.

Retained test/file details keep their original run as the source for reviewed reruns even if a newer watch cycle becomes latest.

Verified with a real 50-suite/500-project selection across independent commands (failed, skipped and todo outcomes), a separately cancelled 50-suite plan, all six adapters, latest-attempt/retention/truncation/duration unit tests, functional copy/save/error/deduplication checks and private desktop export/download. The native download was byte-for-byte identical to the saved synthetic JSON. Desktop preview has 8 completed and 42 not-run suites, with clean, flaky, failed, skipped and todo results.

![Batch report](DEV-74-batch-report.png)
