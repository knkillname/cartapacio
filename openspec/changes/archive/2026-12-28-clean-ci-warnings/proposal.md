# Proposal

## Why

The GitHub Actions Verify workflow succeeds but reports 11 warning annotations: ten ESLint Vue template formatting warnings where Prettier preserves line breaks that `vue/html-indent` and `vue/html-closing-bracket-newline` reject, and one Node.js 20 deprecation warning because workflow steps still reference checkout v4 and setup-node v4.

## What Changes

- Restructure the affected Vue templates in `SearchView.vue`, `MnemonicLabel.vue`, `MarkdownNode.vue`, and `App.vue` so Prettier and ESLint agree without changing rendered markup, labels, or icons.
- Extract the Tasks header-button visibility condition in `App.vue` into a computed property to avoid a multiline `v-if` expression that Prettier and ESLint indent differently.
- Update `.github/workflows/verify.yml` and `.github/workflows/release.yml` action references to Node 24-compatible major versions: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-artifact@v7`, and `actions/download-artifact@v8`.
- Make `npm run lint` fail on any warning with `--max-warnings=0` so `scripts/verify.sh` catches warnings locally and in CI before a push.
- Add workflow contract test assertions for the Node 24 action majors and guard against reverting to deprecated actions.
- Keep workflow behavior, verification commands, packaging, and release triggers unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is a linter and CI runtime maintenance change only.

## Impact

- Renderer: `src/renderer/src/components/SearchView.vue`, `src/renderer/src/components/MnemonicLabel.vue`, `src/renderer/src/components/MarkdownNode.vue`, `src/renderer/src/App.vue`.
- CI workflows: `.github/workflows/verify.yml`, `.github/workflows/release.yml`.
