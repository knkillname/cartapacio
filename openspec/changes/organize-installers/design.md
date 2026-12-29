# Design

## Context

See `proposal.md` - Why. The repository currently keeps three platform-specific release installers at the root: `install.sh`, `install-macos.sh`, and `install-windows.ps1`. They are user-facing GitHub raw URL entry points, unlike the internal build, test, packaging, and release-automation scripts under `scripts/` and the package templates/assets under `packaging/`. The root layout was previously reduced by moving tool configuration under `config/` and gettext inventory under `po/`; installers were intentionally left at the root then, but the Linux installer's ambiguous name and the growing platform set now justify a dedicated home.

## Goals / Non-Goals

**Goals:**

- Give all platform release installers one predictable directory with explicit platform filenames.
- Update every raw URL, smoke invocation, test fixture, i18n source inventory, catalog reference, and documentation link to the new paths.
- Preserve installer behavior, executable permissions, signing/checksum checks, update/repair/uninstall semantics, and localized output.
- Keep `install/` as the only home for user-facing installers and `scripts/` strictly for repository automation.

**Non-Goals:**

- Changing installer logic, download assets, release artifact names, signing requirements, or install layouts.
- Adding root compatibility wrappers, symlinks, or duplicated scripts.
- Moving `packaging/` templates/assets or internal scripts under `scripts/`.
- Changing JSON/POT/PO catalog message content other than the renamed installer usage string and source references.

## Decisions

### Dedicated `install/` directory instead of `scripts/` or `packaging/`

Place the installers under `install/`:

- `install/install-linux.sh`
- `install/install-macos.sh`
- `install/install-windows.ps1`

`install/` communicates that these files are the public installation entry points fetched directly from raw GitHub URLs. `scripts/` is already the internal automation namespace (verification, packaging, i18n, smoke runners), and `packaging/` holds declarative templates/configuration for system packaging rather than executable user entry points. Keeping public entry points separate follows single-responsibility boundaries (**SOLID**) and avoids making users navigate internal tooling. Using one directory and consistent `install-<platform>` basenames keeps discovery and documentation simple (**KISS**) and avoids duplicating per-platform URLs or wrapper scripts (**DRY**).

Alternative considered: `scripts/install-*.sh`. Rejected because smoke/build scripts and user-facing installers have different audiences and lifecycles; mixing them blurs the public raw URL contract.

Alternative considered: `packaging/install/`. Rejected because `packaging/` is for package metadata and templates consumed during builds, while installers are standalone network entry points.

### No root compatibility shims

Rename and move the originals rather than keeping root stubs. The documented one-line URLs are updated everywhere and the release-installer requirements explicitly identify the new stable raw URLs. Two copies or forwarding stubs would violate the single-source expectation and leave ambiguous root clutter. This is a deliberate **BREAKING** raw URL change for the old installer paths.

### Update i18n and tests alongside the move

The Linux installer is a gettext discovery source listed in `po/POTFILES` and required by `scripts/i18n.ts`; its help/usage string is translated in the POT and every shipped PO catalog. Moving it requires updating:

- `po/POTFILES` and the required-path guard in `scripts/i18n.ts`.
- POT/PO source references for `install/install-linux.sh`.
- The translated usage msgid from `install.sh [OPTIONS]` to `install-linux.sh [OPTIONS]` across the template and shipped catalogs.

Fixture-based i18n and packaging tests create or copy the installer path, so they move to the new relative path as well. Smoke scripts invoke the moved installers from the repository checkout.

### Diagram

```mermaid
classDiagram
  class InstallerDirectory {
    +install/install-linux.sh
    +install/install-macos.sh
    +install/install-windows.ps1
  }
  class RawGitHubUrls {
    +main/install/install-linux.sh
    +main/install/install-macos.sh
    +main/install/install-windows.ps1
  }
  class AutomationScripts {
    +scripts/macos-ci-smoke.sh
    +scripts/windows-smoke.ps1
    +scripts/i18n.ts
  }
  class VerificationFixtures {
    +installer/packaging tests
    +i18n/doc/root-layout tests
  }
  class Documentation {
    +README.md
    +docs/installation.md
    +development docs
    +CHANGELOG.md
  }
  class I18nInventory {
    +po/POTFILES
    +po/cartapacio.pot
    +shipped PO catalogs
  }
  RawGitHubUrls --> InstallerDirectory : fetch
  AutomationScripts --> InstallerDirectory : smoke invocation / source validation
  VerificationFixtures --> InstallerDirectory : path assertions and fixtures
  Documentation --> RawGitHubUrls : documents
  I18nInventory --> InstallerDirectory : extracts messages
```

The design applies **SOLID** by separating public installers from internal automation and package metadata, **DRY** by keeping one location and one set of paths referenced by tests, smoke scripts, and docs, and **KISS** by using a plain directory move with consistent naming rather than shims or extra indirection.

## Risks / Trade-offs

- [Old raw GitHub installer URLs stop working] → Update every documented URL and installer self-reference; call out the breaking path change in the proposal, changelog, and documentation, and keep platform filenames explicit under `install/`.
- [Missed path references break smoke scripts, fixtures, or i18n checks] → Search the repository for all legacy installer paths, update code/tests/POTFILES/catalogs/docs together, and run the full strict verification plus i18n and scenario checks.
- [Translated usage string becomes stale] → Update the POT/PO msgid and translations for all five shipped locales and run `scripts/i18n.sh check` with template freshness and catalog validation.
- [Root-layout contract still expects `install.sh`] → Update the contract test to assert root installers are gone and the `install/` platform files exist with executable permissions on POSIX.

## Migration Plan

1. Create `install/` and move each installer with `git mv` so executable modes are preserved.
2. Update references in installer headers/help, smoke scripts, tests, i18n inventory/catalogs, documentation, and the masterplan checklist item.
3. Run focused installer/i18n/doc tests, `scripts/i18n.sh check`, `openspec validate --all --strict`, and the full strict verification/E2E/scenario checks.
4. Roll back by reverting the move and reference updates together; no runtime data or persisted format migration is involved.
