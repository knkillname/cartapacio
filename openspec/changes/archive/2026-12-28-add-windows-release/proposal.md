# Proposal

## Why

Cartapacio has an Electron/Vue codebase and platform path abstractions, but no Windows host verification, packaging, installer, signing, or CI coverage. Windows users need a downloadable portable ZIP and a one-line PowerShell installer/updater from GitHub Releases without Microsoft Store or MSIX publishing, while contributors on Ubuntu 26.04 need fixture and injected-platform tests locally and real Windows execution in hosted CI.

## What Changes

- Complete Windows host parity: use valid file URLs for the renderer, app-data storage roots instead of XDG, Electron/Windows locale resolution, validated folder opening from the command line and Explorer context-menu launches, recursive watcher parity, and the existing IPC, sandbox, opener, asset allowlist, and network-deny boundaries.
- Harden `NodeStorageAdapter` for Windows filesystem behavior: capability-aware directory fsync handling, atomic save/replace and exclusive-create fallbacks where hard links or POSIX mode semantics differ, symlink/junction containment, and explicit reporting for case-insensitive path collisions without overwriting unrelated pages.
- Add a cross-platform Windows bundle staging step producing `Cartapacio-win32-x64` with `Cartapacio.exe`, bundled resources/locales/license/icon, and a `cartapacio-mcp.cmd` launcher that checks for Node.js 22+; publish a deterministic `Cartapacio-<version>-win32-x64.zip` with a SHA-256 checksum from GitHub Releases.
- Add `install-windows.ps1`, a raw GitHub URL one-line PowerShell installer/updater/uninstaller that downloads and verifies the ZIP and checksum and Authenticode signature, installs or updates Cartapacio under `%LOCALAPPDATA%\Programs\Cartapacio` or a custom install directory, creates Start Menu/optional Desktop shortcuts and a per-user Explorer folder context menu, supports pinned versions and `-Uninstall`, preserves user notebooks/preferences/state/Trash, and fails without replacing an existing working installation.
- Add Authenticode signing orchestration with trusted timestamping for `Cartapacio.exe` before ZIP creation. Pull-request/main CI uses unsigned builds; tag releases verify signatures with `signtool` or `Get-AuthenticodeSignature`, and fail closed when certificate secrets are missing.
- Run Windows x64 CI verification on a GitHub-hosted Windows runner for cross-platform unit/component tests, Electron E2E, package staging, PowerShell install/update/uninstall smoke, and data preservation. Ubuntu 26.04 local validation covers pure platform/storage helpers, fixture bundle staging, and static PowerShell installer contract checks; Windows-specific binaries, filesystem, and registry behavior remain CI/host checks.
- Run the Windows x64 job on push, pull-request, and manual `workflow_dispatch` with an unsigned portable ZIP uploaded as a downloadable workflow artifact, so maintainers on Ubuntu can download and inspect real Windows bundles and installer-test logs without creating a tag or using a local Windows machine.
- Document Windows direct GitHub download and PowerShell install/update commands, Node.js requirement for MCP, signing secrets, local-versus-CI limits, and manual host verification. No Microsoft Store, MSIX, or NSIS installer is required.

## Capabilities

### New Capabilities

- `windows-release`: Windows host/filesystem parity, portable ZIP packaging, one-line PowerShell installer/updater, Authenticode signing, release publication, and Windows CI verification with Ubuntu-local fixture testability.

### Modified Capabilities

- `app-shell`: include Windows Electron in the cross-platform host adapter requirement and platform capability isolation contract.

## Impact

- Main host and storage: `src/electron/main/index.ts`, `src/electron/main/adapters/platform-paths.ts`, `locale.ts`, `node-storage.ts`, `node-watcher.ts`, `lifecycle.ts`, and related unit/electron tests.
- Installer and packaging: `install-windows.ps1`, Windows staging scripts, `.ico` asset, `cartapacio-mcp.cmd`, `.github/workflows/verify.yml`, `.github/workflows/release.yml`, and E2E launch adaptations.
- Documentation and coverage: `docs/installation.md`, `docs/development.md`, `docs/development/verification.md`, `docs/development/release-checklist.md`, `docs/development/manual-ui-verification.md`, `docs/home.md`, `README.md`, and `openspec/coverage.yaml`.
