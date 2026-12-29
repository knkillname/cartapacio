# Design

## Context

`scripts/` currently mixes 24 top-level files plus `spec-scenario-coverage/`: verification gates, i18n tooling, release packaging/finalization, platform smoke scripts, metadata checks, coverage modules, and shared TSX runtime helpers. The repository already groups tools by domain elsewhere (`config/`, `packaging/`, `install/`, `po/`). This change gives `scripts/` the same domain organization while keeping existing command names (`npm run verify`, etc.) and behaviors unchanged.

## Goals / Non-Goals

**Goals:**

- Group scripts by clear domain and audience: verification, coverage, i18n, release (with linux/macos/windows/smoke subdomains), and shared library helpers.
- Update all repository-root calculations, relative imports, command invocations, tests, workflows, docs, specs, and coverage evidence to the new paths.
- Keep executable permissions and all CLI contracts/outputs unchanged; preserve historical changelog/archive references.

**Non-Goals:**

- Renaming `package.json` script names or changing verification/release behavior.
- Moving `install/` installers, `packaging/` templates, `config/` tool configs, or runtime `src/` code.
- Adding compatibility wrapper scripts at the old flat paths.

## Decisions

### Domain-first directory structure

Adopt this layout:

```text
scripts/
  lib/tooling-runtime.ts
  verify/{verify.sh,verify-platform.sh,check-source-limits.ts,check-tsconfig.ts}
  coverage/{check-spec-coverage.ts,spec-scenario-coverage/*}
  i18n/{i18n.sh,i18n.ts}
  release/
    check-release-metadata.sh
    linux/{package-release.sh,build-deb.sh,build-rpm.sh,rpm-fedora-smoke.sh,rpm-smoke.ts}
    macos/{package-macos.ts,finalize-macos.ts,macos-release-common.ts,macos-ci-smoke.sh}
    windows/{package-windows.ts,finalize-windows.ts,windows-release-common.ts,windows-smoke.ps1}
    smoke/packaged-app-smoke.ts
```

- `verify/` is the shared quality gate and static-check group; `coverage/` owns the scenario coverage command plus its pure modules; `i18n/` owns gettext tooling; `release/` owns release metadata, platform packaging/finalization/smokes, and shared packaged-app smoke; `lib/` holds the cross-cutting TSX runtime helper.
- Linux packaging/smoke lives under `release/linux/`, macOS under `release/macos/`, Windows under `release/windows/`, and `release/smoke/` holds cross-platform packaged-app smoke code shared by RPM/macOS/Windows smoke scripts. `release/linux/rpm-smoke.ts` forwards to `../smoke/packaged-app-smoke.ts` (**DRY**).
- Each directory has a single responsibility (**SOLID**), one canonical home per script avoids duplicate copies/wrappers (**DRY**), and the layout uses plain moves plus updated paths without extra indirection (**KISS**).

```mermaid
classDiagram
  class ScriptsRoot {
    +lib/
    +verify/
    +coverage/
    +i18n/
    +release/
  }
  class Verify {
    +verify.sh
    +verify-platform.sh
    +check-source-limits.ts
    +check-tsconfig.ts
  }
  class Coverage {
    +check-spec-coverage.ts
    +spec-scenario-coverage/
  }
  class I18n {
    +i18n.sh
    +i18n.ts
  }
  class Release {
    +check-release-metadata.sh
    +linux/
    +macos/
    +windows/
    +smoke/
  }
  class SharedLib {
    +tooling-runtime.ts
  }
  ScriptsRoot --> Verify
  ScriptsRoot --> Coverage
  ScriptsRoot --> I18n
  ScriptsRoot --> Release
  ScriptsRoot --> SharedLib
  Verify --> Coverage : links-only gate
  Verify --> I18n : catalog check
  Release --> I18n : catalog build
  Release --> SharedLib : tsx loader
```

### Root and relative path recalculation

Moved scripts compute the repository root from their new depth (`verify/`, `coverage/`, `i18n/`, `release/` = 2 levels; `release/linux|macos|windows` = 3 levels) or accept argument paths; TypeScript relative imports move with the files (`tooling-runtime` in `lib/`, platform-common next to platform scripts, coverage modules within `coverage/`). Shell/PowerShell smoke/finalizer invocations and package scripts point to the new paths; no root wrapper shims are added.

### Tests and fixture copies follow the new tree

Tests that execute repository scripts or copy them into temporary fixtures use the new paths and copy the required relative tree so root calculations remain valid. Root-layout contract tests assert the old flat script entry points are gone and the organized entry points exist with executable shell bits on POSIX. OpenSpec coverage evidence/test titles referencing script paths are updated to new paths.

## Risks / Trade-offs

- [Missed path reference breaks a test, workflow, or fixture] → Search entire repo for each legacy script path, update scripts/workflows/package.json/tests/docs/specs together, and run full verification plus E2E/scenario coverage.
- [Root-relative scripts run from temp fixtures resolve the wrong repo root] → Recalculate `ROOT`/`REPO_ROOT` based on new depth and update fixture copies under the same relative paths; add focused tests for fixture i18n/limits/metadata copies.
- [Executable bits lost during moves] → Use `git mv` for all files and keep explicit chmod on shell/PowerShell smoke entry points; assert modes in tests.
- [Historical docs/changelog/archive paths] → Update current documentation and active configs, keep historical archived changes/changelog entries untouched, and record the new layout in the Unreleased changelog and audit docs.

## Migration Plan

1. Create the domain directories and `git mv` scripts preserving modes.
2. Relocate `spec-scenario-coverage/` under `coverage/` and update relative imports/root calculations/usage strings.
3. Update `package.json`, workflows, tests/fixture copies, docs, `AGENTS.md`, `openspec/config.yaml`, coverage evidence, and main specs via delta sync.
4. Run focused script/tooling/packaging/doc tests, full strict verification, E2E, and scenario coverage; archive and commit.
