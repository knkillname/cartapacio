# Proposal

## Why

Cartapacio can only be started from a source checkout with `cargo run`, which requires installing a Rust toolchain and GTK4/libadwaita development headers. People who only want to use the application need a one-line install flow like OpenCode's `curl ... | bash` or `wget ... | bash` that downloads a ready-to-run release, verifies it, and integrates the desktop app without a build step.

## What Changes

- Add a repository-hosted `install.sh` that can be piped to `bash` with `wget` or `curl`, detects the Linux CPU architecture, downloads the latest or requested GitHub release tarball and its SHA-256 checksum, verifies the archive, and installs Cartapacio under `~/.local` (or `--prefix`).
- Install the binary, a desktop entry with an absolute `Exec` path, and the scalable application icon into standard user XDG directories; optionally add the binary directory to the user's shell profile unless `--no-modify-path` is passed.
- Add a valid desktop-entry template in `packaging/` that is included in release archives.
- Add a GitHub Actions release workflow triggered by `v*` tags that builds on Ubuntu 26.04 for `x86_64` and `aarch64`, packages self-contained tarballs with checksums, and publishes a GitHub Release.
- Document the one-line install commands, pinned-version and prefix options, and release publishing flow in `README.md`.

## Capabilities

### New Capabilities

- `release-installer`: one-line installation from published GitHub release archives, with platform checks, checksum verification, user-local desktop integration, and reproducible release publication.

### Modified Capabilities

None.

## Impact

- Adds `install.sh`, `packaging/io.github.cartapacio.Cartapacio.desktop`, and `.github/workflows/release.yml`.
- Updates `README.md` installation instructions.
- Requires publishing a GitHub Release tag (`v0.1.0` or later) before the latest-release URL can resolve.
- No Rust source, application behavior, notebook format, preferences, or runtime dependency changes.

## Design overview

```mermaid
flowchart LR
  User["User shell"] -->|"wget/curl ... | bash"| Installer["install.sh"]
  Installer -->|"latest or pinned tag URL"| Release["GitHub Release assets"]
  Release --> Archive["cartapacio-linux-ARCH.tar.gz + .sha256"]
  Installer -->|"verify + extract"| XDG["~/.local/bin and XDG data dirs"]
  Tag["Push v* tag"] --> Workflow["release.yml (Ubuntu 26.04 x64/arm64)"]
  Workflow --> Release
```
