# Proposal

## Why

Installing a Cartapacio development build currently requires cloning the repository, installing Node.js dependencies, and running packaging scripts locally. Users who deliberately want the latest `main` changes — accepting instability — should be able to opt into a rolling development build through the same verified installers, while ordinary users must keep receiving only stable releases.

## What Changes

- Add a `Development build` GitHub Actions workflow triggered on pushes to `main` and manual dispatch that builds Linux (`x86_64`, `aarch64`), macOS (`arm64`, `x64`), and Windows (`x64`) artifacts, publishes checksums and locale assets, and creates or updates a rolling GitHub prerelease tagged `dev`; `releases/latest` continues to resolve stable releases only.
- Add explicit opt-in `--dev` to `install/install-linux.sh` and `install/install-macos.sh`, and `-Dev` to `install/install-windows.ps1`, to download the `dev` prerelease assets with the same checksum, signature, archive-layout, and atomic-install checks as stable installs.
- Reject combining the development option with a pinned version (`--version` / `-Version` or version environment variables), print a clear warning that development builds are unstable and used at the user's own risk, and localize the new Linux installer messages in every shipped catalog.
- Extend installer, release-readiness, and documentation tests; update `docs/installation.md`, the installer help/comment text, and `CHANGELOG.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-installer`: add the rolling development build publication workflow and the Linux `--dev` installer option with warning, version-conflict rejection, localization, and documentation.
- `macos-release`: add the macOS `--dev` installer option selecting `Cartapacio-dev-<arch>.zip` assets from the `dev` prerelease.
- `windows-release`: add the Windows `-Dev` installer option selecting `Cartapacio-dev-win32-x64.zip` assets from the `dev` prerelease.

## Impact

- CI: new `.github/workflows/dev.yml`.
- Installers: `install/install-linux.sh`, `install/install-macos.sh`, `install/install-windows.ps1`.
- Localization: `po/cartapacio.pot` and `po/{es,fr,de,pt_BR,it}/LC_MESSAGES/cartapacio.po`.
- Tests: installer scenario tests, installer packaging tests, Windows/release workflow tests, docs tests.
- Documentation: `docs/installation.md`, `CHANGELOG.md`, and this change's artifacts.
- No change to stable release workflows, application runtime behavior, notebook formats, or MCP behavior.
