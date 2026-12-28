# Tasks

## 1. Screenshot and README redesign

- [x] 1.1 Capture a real screenshot of the running Cartapacio desktop app in Read view with sidebar, Contents panel, tasks, table, code block, and diagram using a clean fixture notebook; save it as `docs/assets/readme-screenshot.png` and inspect readability.
- [x] 1.2 Rewrite `README.md` as a visual, scannable landing page with the screenshot, concise product introduction, highlights, folder/Markdown example, quick-start installer and Debian package instructions, development/MCP links, changelog, and license while preserving all required test contracts.
- [x] 1.3 Add/update documentation contract assertions for the local screenshot asset and README structure; verify `tests/docs.test.ts`, `tests/docs-scenarios-project-documentation.test.ts`, `tests/docs-scenario-install-documentation.test.ts`, and `scripts/i18n.sh check`.
- [x] 1.4 Confirm no documentation notebook page under `docs/` needs content changes beyond the screenshot asset, and record that decision in this task; keep front matter timestamps and links unchanged for unaffected pages. Confirmed: only `docs/assets/readme-screenshot.png` was added; no `docs/` notebook pages changed.

## 2. Refactor and verification

- [x] 2.1 Refactor README wording and any changed tests for clarity/consistency without altering required contracts, verify formatting and source limits, run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, then archive the change and commit it.
