# Tasks

## 1. Development workflow

- [x] 1.1 Add `.github/workflows/dev.yml` triggered on `main` pushes and `workflow_dispatch` to build Linux tarballs plus locale assets, macOS `Cartapacio-dev-<arch>.zip`, and `Cartapacio-dev-win32-x64.zip` with checksums, and publish/update the `dev` prerelease without touching stable `releases/latest`; verify workflow YAML contract tests cover triggers, concurrency, permissions, artifacts, and prerelease publication.
- [x] 1.2 Validate dev workflow builds reuse packaging scripts with `--version dev` for macOS/Windows and package/locale validation for Linux, ensuring checksums and archive layouts are checked before publish; verify static workflow tests assert these steps.

## 2. Linux and macOS installer options

- [x] 2.1 Add `--dev` to `install/install-linux.sh` with instability warning, pinned-version conflict rejection, `dev` asset URL selection (`releases/download/dev`), dev failure diagnostic, and gettext-localized help/warning/error; update `po/cartapacio.pot` and all five shipped `.po` catalogs, and verify `scripts/i18n/i18n.sh check`.
- [x] 2.2 Add `--dev` to `install/install-macos.sh` with warning, `--version` conflict rejection, `VERSION=dev` asset resolution (`Cartapacio-dev-<arch>.zip`), and no API latest lookup; verify script syntax with `bash -n` and new tests.
- [x] 2.3 Extend Linux and macOS installer tests and fake curl fixtures to cover dev URL downloads, warning output, conflict rejection, checksum/signature verification, and unchanged stable installs; verify targeted Vitest suites pass.

## 3. Windows installer option

- [x] 3.1 Add `-Dev` to `install/install-windows.ps1` with instability warning, `-Version`/environment conflict rejection, dev base URL/archive naming, and existing checksum/layout/install behavior; add static contract assertions and update Windows smoke/test coverage to exercise or validate dev option safely without breaking stable release tests.

## 4. Documentation, changelog, and verification

- [x] 4.1 Update `docs/installation.md` to document `--dev` / `-Dev`, the `dev` prerelease source, stability risk warning, and that stable remains default; update `CHANGELOG.md` under Unreleased and verify docs tests and relative links.
- [x] 4.2 Run `scripts/verify/verify.sh`, `openspec validate --all --strict`, and full scenario coverage checks; fix any regressions and confirm `openmcp.json` remains unchanged.
- [x] 4.3 Refactor the new workflow and installer changes/tests to remove duplication and simplify condition handling without changing specified behavior; re-run strict verification.

## Workflow follow-up

- Run the OpenSpec verify-change workflow and resolve every CRITICAL, WARNING, and SUGGESTION finding before archiving.
- Archive the change, commit with the repository author identity, and push.
