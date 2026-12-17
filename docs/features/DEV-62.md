# Result category counts

Category badges show full scoped test counts before pagination or category filtering. All has no badge; other categories show badges only for counts above zero. Failed counts failed outcomes, Flaky counts passed tests with retries, and Skipped / Todo combines both outcomes. Retries are never extra tests. Search includes file, project and test titles. Incomplete collections show an asterisk and a captured-so-far explanation. File import errors remain visible without inventing failed tests.

Verified with 425-test component fixtures, live updates and a real private Paseo 0.21.5 desktop, including category activation and typing without focus loss. All unit and real-runner integration checks pass.

![Result counts in the private Paseo desktop](DEV-62-category-counts.png)
