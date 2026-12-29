# Proposal

## Why

The repository root still mixes three platform-specific release installers with standard project entry points, while the Linux installer retains the ambiguous name `install.sh` even though macOS and Windows have dedicated installer filenames. Grouping all user-facing installers under a dedicated directory makes the platform split explicit, keeps the root focused on standard project files, and separates release installers from internal build, verification, and packaging scripts.

## What Changes

- **BREAKING**: move and rename the Linux installer from `install.sh` to `install/install-linux.sh`, and move the macOS and Windows installers alongside it as `install/install-macos.sh` and `install/install-windows.ps1`.
- Update documented raw GitHub one-line, pinned-version, custom-prefix/install-directory, and uninstall commands to the new `install/` paths, along with installer self-references and usage text.
- Update internal smoke scripts, packaging/i18n fixtures, workflow-facing contract tests, root-layout assertions, and documentation references to the new installer locations.
- Update the gettext source inventory, i18n tooling requirement, POT source references, and translated usage strings for all shipped catalogs to the new Linux installer path.
- Record the new maintenance checklist item in `tmp/masterplan.md` §10.2 and preserve all installer behavior, checksums, signing checks, updates, repairs, uninstall semantics, and user-data preservation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-installer`: the stable raw URL and installer path change from `install.sh` to `install/install-linux.sh` for installation, updates, same-version reinstall, and localized output.
- `macos-release`: the stable raw URL and installer path change from `install-macos.sh` to `install/install-macos.sh` for installation, updates, and reinstall.
- `windows-release`: the stable raw URL and installer path change from `install-windows.ps1` to `install/install-windows.ps1`.
- `app-shell`: the installed desktop-entry rewrite reference in the folder-path launch scenario uses `install/install-linux.sh`.

## Impact

- Installers: root `install.sh`, `install-macos.sh`, and `install-windows.ps1` move under `install/`; documented raw install URLs change.
- Tooling/tests: smoke scripts, `scripts/i18n.ts`, `po/POTFILES`, POT/PO catalogs, installer/packaging/i18n/doc scenario tests, and root-layout checks.
- Documentation: `README.md`, `docs/installation.md`, `docs/development.md`, development/release/i18n/platform notes, and `CHANGELOG.md`.
