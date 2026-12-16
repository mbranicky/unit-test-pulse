# Reviewed targeted reruns

Review failed or flaky tests before launching a monitored rerun. Existing test/file details also offer a review action. The preview shows the original runner/version, project, native configuration switches, selected files and exact-test versus entire-file scope. Unsupported exact Node/duplicate-title selection requires a separate explicit file-level review. Unknown replay context, unsafe native options, unavailable executables and unsupported multi-project replay receive explanations.

New executions retain only understood replay configuration switches and safe Node startup arguments; secret environment values are never stored. Reruns use the current daemon environment and current configuration files, preserving supported original loaders/preloads/reporters and native exit codes. Historical runs without replay context cannot be relaunched safely.

Each rerun uses the monitored helper, has a parent-run link and leaves original/batch results intact. Pending launches are deduplicated and controls remain mounted while new results arrive. Cancellation affects only plugin-owned rerun processes. Native startup/capture failures remain visible; execution completion does not mean tests passed.

Verified through all six real adapters with preload/setup configuration, unselected passing-test markers, source immutability, job deduplication and cancellation of an active quiet test. Panel tests cover review-before-launch, double clicks, startup errors, repeated refreshes and retained controls while pinning the source. Real private desktop launch, completion and linked-result navigation pass.

![Review a targeted rerun using generated private fixtures](DEV-70-targeted-rerun.png)
