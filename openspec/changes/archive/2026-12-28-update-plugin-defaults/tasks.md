# Tasks

## 1. Default flags and contract tests

- [x] 1.1 Change `SHELL_PLUGINS` descriptor defaults in `src/core/features/registry.ts`: `tasks-explorer` `defaultEnabled: false` and `productivity` `defaultEnabled: true`; keep scopes, labels, descriptions, availability, and all other plugin defaults unchanged.
- [x] 1.2 Update focused tests to assert the new descriptor defaults and resolved default plugin set: update `tests/unit-core/config.test.ts` and `tests/unit-core/productivity-layout.test.ts`, add a Notebook Settings component assertion that Tasks Explorer defaults off and Productivity defaults on, and update any E2E fixture that exercises the Tasks view to opt in explicitly.
- [x] 1.3 Update `openspec/coverage.yaml` scenario keys and evidence titles for the renamed defaults scenarios, and verify `npm run check:scenarios:links`.

## 2. Documentation and refactor

- [x] 2.1 Update the main `productivity-workflow` spec Purpose wording and all affected `docs/` pages that state default plugin behavior (user guide, preferences, tasks, productivity, home, notebooks, MCP, locale/manual verification, shell-plugin guide, spec parity), refresh `updated` timestamps and relative links, and verify `tests/docs.test.ts` and `scripts/i18n.sh check`.
- [x] 2.2 Refactor touched code/tests/docs for clarity and consistency without changing specified behavior, keep files at or below 1,000 lines with module overviews/TSDoc, and run the full strict verification (`bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`), then archive the change and commit it.
