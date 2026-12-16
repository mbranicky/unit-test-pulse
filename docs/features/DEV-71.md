# Navigate failures

Previous failure and Next failure traverse the full selected run's failed tests and explicitly labeled file/startup errors. Scope follows the original file/search selection, independent of the displayed page or category. Navigation switches the list to Failed and focuses the selected target, expanding its file and diagnostic details. Show all files or Show tests returns to ordinary browsing.

The position indicator includes file-error targets without inventing failed tests or changing test badges. Boundaries disable ineffective actions. Live updates preserve the selected identity when available; removed targets receive a clear message without passive navigation or focus changes. Manual expansion of unrelated files and tests survives focus changes. Late diagnostic/source responses cannot replace a newer target or reopen a closed dialog.

Verified with functional Previous/Next actions across collapsed file pages and beyond the 200-test payload boundary, duplicate identities, startup errors, live resolution, expansion preservation and delayed-response races. Real private Paseo desktop navigation opens the correct source/diagnostics and respects first/last boundaries.

![Failure navigation](DEV-71-failure-navigation.png)
