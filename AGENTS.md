# Project instructions

- Implement every new feature and bug fix on a feature branch created from the latest `origin/main`. Fetch origin before creating the branch; do not implement directly on `main`.

- Keep runner integrations separate from the shared result model and panel.
- Never infer per-test log ownership from interleaved process output.
- Preserve monitored project configuration, existing reporters, and exit behavior.
- Change the plugin version only when the user explicitly requests a version change.
- Use minor version increments for features; reserve patch version increments for bug fixes.
- Run `npm run check` and real runner integration tests before delivery.

- Support only the latest two stable Paseo release lines: minor lines while Paseo is 0.x, major lines from 1.0 onward. On compatibility updates, advance both manifest bounds, the minimum SDK, CI targets and current documentation together; preserve historical release records.

- For every UI/design decision, apply the `unslop` skill. Use Cypress Pulse as the established reference and keep shared navigation, layout, and interaction patterns aligned.

- During an active user review, accumulate refinements on one review branch. Wait for the user to finish the review and request a PR before creating one.

- Use the shared `ActionRow` for related controls. Ordinary actions are content-sized and left-aligned; rows wrap as needed. Keep tabs flat and whole-card/file selectors intentionally full-width.
