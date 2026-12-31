# Design

## Context

Cartapacio publishes stable releases from `v*` tags through `.github/workflows/release.yml`; installers resolve `releases/latest` or a pinned tag and verify checksums and platform signatures. The repository verification workflow builds dry-run artifacts on every push but does not publish a public, unauthenticated download channel. A development channel needs stable public asset URLs, the same verification guarantees as stable installs, and an explicit opt-in so normal users are unaffected.

## Goals / Non-Goals

**Goals:**
- Publish latest `main` artifacts under a stable GitHub prerelease tag `dev` on every push to `main` and manual dispatch.
- Give all three installers an explicit development flag: `--dev` (Linux/macOS), `-Dev` (Windows).
- Keep checksum, signature, layout, atomic install, uninstall, and data-preservation safety identical to stable installs.
- Clearly warn users and reject ambiguous flag combinations.

**Non-Goals:**
- No auto-update channel, background polling, version picking from `main` commits, or changes to stable release resolution.
- No source builds on end-user machines and no requirement for a local development toolchain.
- No change to stable release signing/notarization expectations.

## Decisions

### Rolling `dev` prerelease tag instead of GitHub Actions artifacts

A new `.github/workflows/dev.yml` runs on `push` to `main` and `workflow_dispatch`, with `contents: write`, a `development-release` concurrency group cancelling superseded runs, and build jobs for Linux (`x86_64`, `aarch64`), macOS (`arm64`, `x64`), and Windows (`x64`). Assets use fixed development names:

- Linux: `cartapacio-linux-<arch>.tar.gz`, its `.sha256`, and `cartapacio-locale-<locale>.mo`.
- macOS: `Cartapacio-dev-<arch>.zip` and `.sha256`.
- Windows: `Cartapacio-dev-win32-x64.zip` and `.sha256`.

The publish job creates or updates a prerelease tagged `dev` with `gh release create --prerelease` / `gh release edit --prerelease` and `--clobber` uploads, plus notes warning that builds are unstable. GitHub's `releases/latest` endpoint ignores prereleases, so stable resolution is unchanged. Actions artifacts were rejected because their download API requires authentication/expiry handling and is less stable for end users.

### Build jobs reuse the existing packaging scripts with fixed `dev` version

Linux jobs reuse `scripts/release/linux/package-release.sh` and compile locale assets. macOS jobs run `scripts/release/macos/package-macos.ts` and `finalize-macos.ts` with `--version dev --mode adhoc`. Windows jobs run `scripts/release/windows/package-windows.ts` and `finalize-windows.ts` with `--version dev --mode unsigned`. No packaging script needs a new version schema because the `dev` label is only used in filenames and display metadata for the prerelease; stable metadata validation remains untouched.

### Shared installer behavior with explicit flags

Linux and macOS bash installers add a `DEV=0` variable, parse `--dev` (and support environment `CARTAPACIO_DOWNLOAD_BASE` unchanged for tests), reject `DEV=1` with a non-empty `VERSION`, print a warning before download, and select `BASE_URL="https://github.com/${REPO}/releases/download/dev"`. Linux keeps asset names unchanged and displays `dev` in the download line; macOS uses `VERSION=dev` so the archive resolves to `Cartapacio-dev-<arch>.zip` without calling the latest-release API. Windows adds `[switch]$Dev`, rejects `-Dev` with `-Version`/`CARTAPACIO_VERSION`, sets the same `dev` base URL and archive name, and prints a warning. Existing `CARTAPACIO_DOWNLOAD_BASE`/local-file override remains usable and dev flag takes precedence over API resolution.

```mermaid
sequenceDiagram
  actor User
  participant Installer
  participant GitHub as GitHub Release dev
  participant Local as Local installation
  User->>Installer: --dev / -Dev
  Installer->>Installer: reject if pinned version is set; print risk warning
  Installer->>GitHub: GET /releases/download/dev/<platform dev asset> + .sha256
  GitHub-->>Installer: archive + checksum (+ locale assets)
  Installer->>Installer: verify SHA-256, signature/layout
  Installer->>Local: atomic replace preserving user data
```

```mermaid
classDiagram
  class DevPublishWorkflow {
    +onPushMain()
    +onWorkflowDispatch()
    +buildPlatformMatrix()
    +publishPrereleaseTagDev()
  }
  class LinuxInstaller {
    +parseFlag(--dev)
    +rejectVersionConflict()
    +useDevBaseUrl()
    +warnUnstable()
  }
  class MacInstaller {
    +parseFlag(--dev)
    +setVersionDev()
    +warnUnstable()
  }
  class WindowsInstaller {
    +param([switch]$Dev)
    +rejectVersionConflict()
    +useDevBaseUrl()
    +warnUnstable()
  }
  DevPublishWorkflow --> GitHubDevRelease : uploads fixed dev assets
  LinuxInstaller --> GitHubDevRelease : downloads dev tarball + locales
  MacInstaller --> GitHubDevRelease : downloads Cartapacio-dev-arch.zip
  WindowsInstaller --> GitHubDevRelease : downloads Cartapacio-dev-win32-x64.zip
```

### Localization and tests

New Linux installer strings use gettext msgids (`--dev` help line, instability warning, version-conflict error, failure message) and are translated in all shipped `.po` catalogs; `po/cartapacio.pot` is regenerated with the repository i18n tool. Tests extend fake GitHub mirrors/curl fixtures to accept `/releases/download/dev/...`, verify dev URLs, warnings, version conflict rejection, and checksum/signature safety; workflow/static tests assert `.github/workflows/dev.yml` publishes prerelease `dev` and does not alter stable release resolution.

## Risks / Trade-offs

- [Every push to main triggers expensive cross-platform builds and replaces `dev` assets] → Use concurrency with cancellation, fixed non-versioned dev assets, and publish only after all matrix jobs succeed.
- [Users mistake dev builds for stable releases] → Require explicit `--dev`/`-Dev`, print a clear warning, name assets `Cartapacio-dev-*`, mark GitHub release as prerelease, and document the risk.
- [Dev tag could be confused with release metadata validation] → Dev workflow does not call `check-release-metadata.sh` and uses `--version dev` only for packaging; stable `v*` release workflow is unchanged.
- [Fake curl fixtures only understand stable URLs] → Extend installer test fixtures to support the `dev` tag and add direct URL assertions.
