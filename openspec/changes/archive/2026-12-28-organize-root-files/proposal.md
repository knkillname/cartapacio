# Proposal

## Why

The repository root mixes standard project entry points with tool-specific configuration files and a stray empty Cartapacio note. Moving tool configuration into `config/` and the gettext source inventory into `po/` reduces root clutter while preserving standard root files expected by users, package tooling, and the repository workflow.

## What Changes

- Group build, lint, test, documentation, formatting, and E2E configuration under `config/`: Electron Vite, ESLint, Playwright, Vitest, TypeDoc, TypeDoc's tsconfig, Prettier config, and Prettier ignore file.
- Move `POTFILES` to `po/POTFILES` alongside the gettext template and catalogs, updating the i18n tool and tests.
- Remove the unreferenced empty root `cartapacio.md` note.
- Update package scripts, TypeScript/ESLint/Vitest/TypeDoc/Playwright/Prettier path handling, CI workflow configuration detection, tests, and documentation references.
- Keep standard/published root files in place: `package.json`, `package-lock.json`, `tsconfig.json`, `README.md`, `CHANGELOG.md`, `LICENSE`, `AGENTS.md`, `.gitignore`, `install.sh`, and `openmcp.json`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is repository/tooling organization only.

## Impact

- Root: moves configuration files into `config/` and `POTFILES` into `po/`; removes stray `cartapacio.md`.
- Tooling/CI: `package.json` scripts, `tsconfig.json` include paths, `.github/workflows/verify.yml`, `scripts/i18n.mjs`, and relative paths inside moved configs.
- Tests/docs: path assertions in docs/app-shell, i18n, and packaging tests; developer documentation references to tool configuration and the gettext inventory.
