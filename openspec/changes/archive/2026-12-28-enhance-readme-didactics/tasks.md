# Tasks

## 1. README visual and didactic enhancements

- [x] 1.1 Enrich `README.md` with consistent emojis in headings and highlights, a visual “Start here” documentation map table, a folder-to-wiki mapping table, a GitHub `[!TIP]` callout, and a compact Mermaid architecture flow diagram while preserving screenshot, positioning, required links, installer commands/flags, changelog, and license.
- [x] 1.2 Update README documentation contract assertions for the emoji headings and didactic resources (tables, alert, Mermaid flow, documentation-map links) update `config/typedoc.json` to accept the Mermaid README block without warnings, and verify `tests/docs.test.ts`, `tests/docs-scenarios-project-documentation.test.ts`, `tests/docs-scenario-install-documentation.test.ts`, and `npm run docs:check`.
- [x] 1.3 Confirm no `docs/` notebook page or translation catalog changes are required for this README-only presentation update, and record that decision in this task. Confirmed: no `docs/` notebook pages or translation catalogs were changed.

## 2. Refactor and verification

- [x] 2.1 Refactor README formatting/wording and changed tests for clarity and consistency, stay within source limits, run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, then archive the change and commit it.
