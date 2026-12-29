# Tasks

## 1. Tooling runtime and configuration

- [x] 1.1 Add pinned `tsx` and `jiti` devDependencies, enable `allowImportingTsExtensions` plus `scripts/**/*.ts` and `config/eslint.config.ts` in `tsconfig.json`, and convert `config/eslint.config.js` to strict typed `config/eslint.config.ts`.
- [x] 1.2 Update `package.json` scripts and shell entry points to execute `.ts` tooling with `node --import tsx`, update `scripts/verify.sh`, `scripts/verify-platform.sh`, `scripts/i18n.sh`, and release/smoke shell helpers, and update `scripts/check-source-limits.ts` extensions to remove `.js`/`.mjs`.
- [x] 1.3 Update workflows and test/fixture references from `.mjs` to `.ts` with an absolute `tsx` loader helper for temporary fixture copies, updating expected command strings and config paths.

## 2. Convert tooling modules to strict TypeScript

- [x] 2.1 Convert `scripts/check-source-limits.mjs`, `scripts/check-tsconfig.mjs`, `scripts/i18n.mjs`, and `scripts/packaged-app-smoke.mjs`/`scripts/rpm-smoke.mjs` to strict typed `.ts` modules with TSDoc and no explicit `any`.
- [x] 2.2 Convert `scripts/spec-scenario-coverage/{scenarios,manifest,reports,coverage}.mjs` and `scripts/check-spec-coverage.mjs` to strict typed `.ts` modules with shared coverage types and preserved CLI diagnostics.
- [x] 2.3 Convert `scripts/macos-release-common.mjs`, `scripts/package-macos.mjs`, and `scripts/finalize-macos.mjs` to strict typed `.ts` modules and update all internal script invocations to `.ts`.
- [x] 2.4 Convert the Windows release tooling modules (`scripts/windows-release-common.mjs`, `scripts/package-windows.mjs`, `scripts/finalize-windows.mjs`) to strict typed `.ts` modules while preserving their working-tree behavior and tests.

## 3. Documentation, verification, and refactor

- [x] 3.1 Update `docs/development.md`, `docs/installation.md`, `docs/development/verification.md`, `docs/development/scenario-coverage.md`, `docs/development/internationalization.md`, `docs/development/release-checklist.md`, `docs/development/locale-verification.md`, `docs/development/platform-spikes.md`, `docs/development/spec-parity.md`, `AGENTS.md`, and `tmp/masterplan.md` §10 with TypeScript tooling paths, commands, refreshed `updated` timestamps, and the new checklist entry; verify docs validation and link checks pass.
- [x] 3.2 Refactor the converted tooling modules for shared helpers, clear interfaces, and concise typed functions without altering CLI behavior, keep every source file under 1,000 lines with overviews/TSDoc, then run `bash scripts/verify.sh`, `npm run check:scenarios`, and `openspec validate --all --strict`, archive the change, and commit it.
