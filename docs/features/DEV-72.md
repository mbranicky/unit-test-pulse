# Active suites and quiet periods

An active run shows the observed elapsed time of its running suites, including suites outside the current file filter or page. These are capture-observation timings and can include startup/import work. Older results without suite timing use a labeled run elapsed fallback. Concurrent suites remain individually identifiable.

After 90 seconds without captured test/file progress, the panel offers a quiet-period notice and suggests reviewing logs/source. Ordinary console output does not reset this timer. Quiet does not establish a hung process or a failed test. Watch mode waiting for changes, finished/interrupted runs and unavailable connections have separate states. Server timestamps compensate for client clock differences; reload preserves timing and restores cancellation for active plugin-owned reruns.

Verified with deterministic timing boundaries, meaningful/duplicate/log event transitions, cancellation, disconnected/watch states, filtered active suites and real Node runner capture. A private Paseo desktop run was observed for a real 90-second quiet period, then cancelled through the restored owned-run control.

![Activity timing](DEV-72-activity-timing.png)
