# Proposal

## Why

The repository `scripts/` directory has grown into a flat mix of verification gates, i18n tooling, scenario-coverage tooling, release packaging/finalization, platform smoke tests, and shared runtime helpers. The flat layout makes ownership and entry points hard to discover and encourages accidental coupling between unrelated automation domains. Grouping automation by domain under `scripts/` keeps each concern discoverable while preserving every existing command behavior and package script entry point name.

## What Changes

- Move repository automation under domain directories:
  - `scripts/verify/` for `verify.sh`, `verify-platform.sh`, `check-source-limits.ts`, and `check-tsconfig.ts`.
  - `scripts/coverage/` for `check-spec-coverage.ts` and `spec-scenario-coverage/`.
  - `scripts/i18n/` for `i18n.sh` and `i18n.ts`.
  - `scripts/release/linux/`, `scripts/release/macos/`, `scripts/release/windows/`, and `scripts/release/smoke/` for packaging, finalization, metadata, RPM/macOS/Windows smoke scripts, and shared packaged-app smoke code; `check-release-metadata.sh` stays at `scripts/release/`.
  - `scripts/lib/` for shared `tooling-runtime.ts`.
- Update internal relative imports, repository-root resolution, shell/TypeScript/PowerShell script invocation paths, `package.json` script targets, GitHub workflows, tests/fixture copies, OpenSpec specs/coverage evidence, `AGENTS.md`, documentation, and the changelog.
- Preserve all script CLI arguments, outputs, executable permissions, package.json command names, and workflow behavior.
- Update root-layout contract tests to assert the old flat script paths are gone and the new organized paths exist (with executable checks for shell entry points).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: the strict verification scenario references `scripts/verify/verify.sh`.
- `release-readiness`: the continuous integration requirement references the shared `scripts/verify/verify.sh` command list.
- `spec-scenario-coverage`: the shared verify link-integrity scenario references `scripts/verify/verify.sh`.

## Impact

- Automation scripts and internals: all files under `scripts/`.
- Repository integrations: `package.json`, `.github/workflows/*.yml`, `tests/**`, `docs/**`, `README.md`, `AGENTS.md`, `CHANGELOG.md`, `openspec/config.yaml`, `openspec/coverage.yaml`, and affected main specs.
- No runtime application behavior or persisted data formats change.
