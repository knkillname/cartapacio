# Tasks

## 1. Warning cleanup

- [x] 1.1 Remove all Vue template ESLint warnings in `SearchView.vue`, `MnemonicLabel.vue`, `MarkdownNode.vue`, `App.vue`, `SidebarNode.vue`, and `productivity/ProductivityView.vue` while keeping Prettier formatting, rendered semantics, and accessibility labels unchanged.
- [x] 1.2 Update `.github/workflows/verify.yml` and `.github/workflows/release.yml` to Node 24-compatible action majors (`checkout@v7`, `setup-node@v7`, `upload-artifact@v7`, `download-artifact@v8`) without changing workflow behavior, add contract assertions for those versions, and make `npm run lint` fail on warnings with `--max-warnings=0`.
- [x] 1.3 Confirm no documentation notebook or spec-level behavior update is required for this warning cleanup, then run `npm run format:check`, `npm run lint` with zero warnings, focused workflow/component tests, `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`.
- [x] 1.4 Refactor the touched renderer templates for clarity and reuse without changing behavior, re-run `bash scripts/verify.sh`, then archive the change and commit/push the cleanup.
