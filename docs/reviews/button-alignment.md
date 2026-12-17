# Button alignment audit

Review snapshot: 2026-12-17, on `fix/detail-action-row`.

The shared Action now sizes to its content, stays aligned to the start of its container and constrains long labels to available width. ActionRow groups related controls with an 8 px gap and wrapping. This addresses the repeated column-stretching cause rather than fixing only individual screenshots.

Ordinary actions use the existing outlined button family and icons. Filter/report tabs and Recent runs navigation stay flat; file headers and comparison chooser cards keep their intentional full-width selection targets. Existing themes, labels, tooltips and execution safeguards remain in place.

| Area | Audited correction |
| --- | --- |
| Test details and source | Rerun/history/copy row; copy/open-file source row; missing-source fallback remains available |
| Reruns | Category, file fallback, launch/close, cancellation and result-link rows |
| Run diagnostics | Copy action no longer stretches across its column |
| Logs | Follow/copy controls and wrapping beginning/next paging |
| Files and tests | File errors, show-tests/logs footer, test-details/logs pairs, back and paging controls |
| Batches | Inspect/select/report group; source-run actions stay content-sized |
| Comparison and history | Diagnostic links, earlier-run chooser, execution links and wrapping pagination |
| Agent setup and activity | Install/update/retry controls and active-suite expansion |

Verification covers all 57 Action call sites. Typecheck, 71 unit tests and all 210 integration tests pass. Integration coverage includes a regression proving that the grouped full-file action keeps its retained run/project scope after the latest run changes, without creating a duplicate fallback button.

A headless React Native Web fixture matrix passes 39 component/viewport/theme combinations: 13 views and states at 1100 px dark, 320 px dark and 1100 px light. It uses mocked RPCs/host services to cover uncommon states such as setup errors; it is not a native-platform acceptance claim. Actual isolated Paseo 0.21.5 checks additionally verify diagnostics sizing, log paging, comparison actions and grouped source controls. No clipboard writes, rerun launches or skill installation were performed during those host checks.

![Grouped source and test-detail actions in the separate Paseo instance](button-alignment-source.png)

Design review follows [Unslop by Damir Sokolovsky](https://heydamir.design/unslop), CC BY 4.0, using the existing Pulse interface as its reference. These are accumulated review changes; no version bump or publication is part of this audit.
