# Tasks

## 1. Move scripts by domain and update internals

- [x] 1.1 Create `scripts/{lib,verify,coverage,i18n,release/{linux,macos,windows,smoke}}` and `git mv` all existing scripts and `spec-scenario-coverage/` into their domain directories, preserving executable permissions on shell/PowerShell entry points.
- [x] 1.2 Update repository-root calculations, relative imports, usage/help paths, shell/TypeScript/PowerShell internal invocations, and `package.json` script targets for the new layout without changing behavior.
- [x] 1.3 Update GitHub verify/release workflows to invoke the new script paths and verify shell syntax and PowerShell static contracts.

## 2. Update tests, fixtures, specs, and coverage evidence

- [x] 2.1 Update all tests and temporary fixture copies to execute/copy scripts at the new paths, including relative `scripts/i18n/i18n.ts`, `scripts/verify/check-source-limits.ts`, packaging fixture copies, and command assertions.
- [x] 2.2 Add or update root-layout contract checks to assert legacy flat script paths are absent and organized entry points exist with executable modes where applicable.
- [x] 2.3 Update `openspec/coverage.yaml` evidence titles/paths, `openspec/config.yaml`, `AGENTS.md`, and active docs references; sync the `app-shell`, `release-readiness`, and `spec-scenario-coverage` delta specs to main specs.

## 3. Documentation update

- [x] 3.1 Update `README.md`, `docs/installation.md`, affected `docs/development*.md` pages (development, verification, internationalization, locale verification, release checklist, platform spikes, scenario coverage, spec parity, API docs, translation glossary, markdown capability guide), and add a breaking-free layout note under `CHANGELOG.md` Unreleased, refreshing `updated` timestamps on documentation notebook pages.
- [x] 3.2 Add the maintenance checklist entry (`OS-52 · organize-scripts`) to `tmp/masterplan.md` §10.2 mapping one-to-one to this OpenSpec change.

## 4. Refactor and final verification

- [x] 4.1 Refactor any duplicated script-path logic or fixture setup introduced by the move without changing behavior, verify no legacy flat script path references remain outside historical changelog/archive/test-absence assertions, run focused script/packaging/docs tests, full `scripts/verify/verify.sh`, E2E, scenario coverage, `openspec validate --all --strict`, and the OpenSpec verify-change workflow; resolve every finding, then archive the change and commit.
