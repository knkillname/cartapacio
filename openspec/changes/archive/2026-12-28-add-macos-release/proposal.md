# Proposal

## Why

Cartapacio already has a partial macOS Electron host model for storage roots, appearance, and application lifecycle, but it cannot be built, signed, notarized, installed, or updated as a downloadable macOS application. Direct GitHub distribution with a signed/notarized app archive and a one-line bash installer/updater is sufficient; no Mac App Store or other official store is needed. Contributors on Ubuntu 26.04 still need to validate the cross-platform parts without a local Mac.

## What Changes

- Complete macOS host integration: load the renderer through a valid file URL, handle Finder `open-file` folder events before and after ready, preserve single-instance/activate/window-close behavior, and resolve UI locale and appearance from Electron/macOS APIs instead of Linux-only environment assumptions.
- Add a cross-platform macOS bundle staging script and packaging templates that turn an Electron.app distribution into `Cartapacio.app` with the application identity, `Info.plist`, `.icns` icon, resources, locale catalogs, license, and `cartapacio-mcp` launcher; publish signed/notarized `Cartapacio-<version>-arm64.zip` and `Cartapacio-<version>-x64.zip` with SHA-256 checksums from GitHub Releases.
- Add `install-macos.sh`, a raw GitHub URL one-line bash installer and updater that detects architecture, downloads the matching ZIP and checksum, verifies checksum and signature/notarization, installs or updates `Cartapacio.app` under `~/Applications` or `--prefix`, installs `cartapacio-mcp`, supports `--version`, `--prefix`, and `--no-modify-path`, and replaces applications atomically while preserving user data.
- Keep direct-download Developer ID signing, hardened runtime, notarization, and stapling so Gatekeeper accepts the downloaded application without any App Store publishing. Unsigned/ad-hoc builds are used for pull-request and main-branch CI; tag releases fail closed when signing/notarization credentials are unavailable and never publish unsigned official assets.
- Add macOS arm64 and x64 CI verification jobs running cross-platform tests, Electron E2E, installer/update tests, and packaging/signing orchestration checks, while keeping Debian/Linux-only packaging suites enforced on Linux.
- Run those macOS jobs on push, pull-request, and manual `workflow_dispatch` with unsigned/ad-hoc ZIPs uploaded as downloadable workflow artifacts, so maintainers on Ubuntu can download and inspect real macOS bundles and installer-test logs without creating a tag.
- Keep Ubuntu 26.04 as the local development host: pure host/installer/packaging tests run locally with fixture Electron.app trees, fake download/tool stubs, and mocked Electron APIs; real macOS build, launch, installer, signing, and notarization checks run in GitHub-hosted macOS runners.
- Document the direct GitHub download and bash install/update command, signing secrets, local-versus-CI verification limits, and manual host checks. No Mac App Store or DMG artifact is required.

## Capabilities

### New Capabilities

- `macos-release`: macOS host parity, app bundle staging and ZIP packaging, one-line bash installer/updater, direct-download Developer ID signing/notarization, release assets, and macOS CI verification with Ubuntu-local fixture testability.

### Modified Capabilities

None.

## Impact

- Renderer/main host: `src/electron/main/index.ts`, `src/electron/main/adapters/locale.ts`, platform/lifecycle helpers, and macOS packaging assets/templates.
- Installer and packaging: `install-macos.sh`, macOS staging/finalization scripts, `.github/workflows/verify.yml`, `.github/workflows/release.yml`, and E2E launch adaptations.
- Tests and documentation: platform-injected host tests, fixture bundle/staging/installer tests runnable on Ubuntu, macOS CI smoke/E2E, `docs/installation.md`, `docs/development.md`, `docs/development/verification.md`, `docs/development/release-checklist.md`, `docs/development/manual-ui-verification.md`, `README.md`, and `openspec/coverage.yaml`.
