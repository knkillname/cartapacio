# Tasks

## 1. Move installers and update internal references

- [x] 1.1 Create `install/` and move `install.sh` to `install/install-linux.sh`, `install-macos.sh` to `install/install-macos.sh`, and `install-windows.ps1` to `install/install-windows.ps1` with `git mv`, preserving executable permissions on the shell installers.
- [x] 1.2 Update installer header examples, help/usage self-references, raw GitHub URLs, and usage basenames in all three moved installers without changing behavior.
- [x] 1.3 Update `scripts/macos-ci-smoke.sh` and `scripts/windows-smoke.ps1` to invoke the moved installer paths, and verify shell syntax and static PowerShell contracts.

## 2. Update tests, i18n, and catalog references

- [x] 2.1 Update installer, packaging, release-workflow, documentation, root-layout, and i18n fixture tests to use `install/install-linux.sh`, `install/install-macos.sh`, and `install/install-windows.ps1`, updating copied fixture trees and documented raw URL assertions.
- [x] 2.2 Update the root-layout contract test to verify the old root installer files are absent and the three `install/` platform files exist, with executable mode checks for the shell installers.
- [x] 2.3 Update `po/POTFILES` and the required installer path in `scripts/i18n.ts`; update `po/cartapacio.pot` and all shipped PO catalogs for the new source references and renamed Linux installer usage string, including translations in every shipped locale.
- [x] 2.4 Run focused installer/i18n/doc tests, `bash -n install/install-linux.sh install/install-macos.sh`, and `scripts/i18n.sh check`, fixing any cross-platform path issues.

## 3. Documentation update

- [x] 3.1 Update `README.md`, `docs/installation.md`, and affected `docs/development*.md` pages (development, internationalization, manual UI verification, platform spikes, release checklist, spec parity) to use the new `install/` paths and raw URLs, refresh `updated` timestamps on modified documentation notebook pages, and add the breaking raw URL move to `CHANGELOG.md` under `Unreleased`.
- [x] 3.2 Add the new maintenance checklist entry (`OS-51 · organize-installers`) to `tmp/masterplan.md` §10.2 mapping one-to-one to this OpenSpec change.

## 4. Refactor and final verification

- [x] 4.1 Refactor any duplicated installer-path logic or assertions introduced by the move without changing behavior, verify no legacy root path references remain except historical changelog/archive content, run the full strict verification, E2E, scenario coverage, `openspec validate --all --strict`, and the OpenSpec verify-change workflow, resolve every finding, then archive the change and commit it.
