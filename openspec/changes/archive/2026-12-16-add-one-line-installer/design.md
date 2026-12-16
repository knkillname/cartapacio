# Design

## Context

Cartapacio is a dynamically linked GTK4/libadwaita desktop application targeting Ubuntu 26.04. Developers run it with `cargo run`, but end users need a prebuilt binary plus launcher metadata and an icon. The repository has no release workflow, packaging metadata, or installer yet. The installer pattern requested is a single-line shell pipeline (`wget ... | bash` or `curl ... | bash`), matching how OpenCode and OpenSpec are installed.

## Goals / Non-Goals

**Goals:**

- Install the latest or a pinned Cartapacio release on Ubuntu 26.04 for `x86_64` and `aarch64` with one command.
- Download a prebuilt archive, verify its SHA-256 checksum, and install it atomically under `~/.local` or a custom prefix.
- Provide a desktop launcher and icon so Cartapacio appears in the GNOME application grid.
- Keep the installer dependency-light and safe to run when its script is piped through stdin.
- Publish release archives automatically from version tags with no duplicate metadata between the repository and installer.

**Non-Goals:**

- No uninstall command, auto-updater, release signing/PGP, or custom domain/CDN hosting.
- No `.deb` package, Flatpak, Snap, or distro repository.
- No support for non-Linux systems or older GTK/libadwaita releases.
- No changes to the Rust application or runtime dependency policy.

## Decisions

### 1. Self-contained architecture-specific release archives

Each release publishes `cartapacio-linux-<arch>.tar.gz` for `x86_64` and `aarch64`, with a sibling `.sha256` file. The archive contains one top-level directory with the release binary, `LICENSE`, the desktop entry, and the app icon. Keeping stable asset names lets the installer use GitHub's `/releases/latest/download/` redirect without an API call or JSON parsing; pinned installs use `/releases/download/v<version>/`.

### 2. Installer is one bash script with no stdin reads

`install.sh` starts with `#!/usr/bin/env bash` and `set -euo pipefail`. It never prompts or reads standard input, because piped invocation already uses stdin for the script itself. It uses `curl` or `wget` for downloads, `tar` for extraction, and `sha256sum` or `shasum` for verification. Options are passed after `bash -s --`: `--version`, `--prefix`, and `--no-modify-path`.

Installation writes to temporary filenames and renames into place so a running Cartapacio binary is never truncated. The desktop entry's `Exec=` line is rewritten to the absolute installed binary path so the application launches from the desktop even when `~/.local/bin` is absent from the session `PATH`. The installer never skips checksum verification; a missing checksum or mismatched hash aborts before any file is installed.

### 3. User-local XDG installation and idempotent PATH update

Default prefix is `$HOME/.local`, producing `<prefix>/bin/cartapacio`, `<prefix>/share/applications/io.github.cartapacio.Cartapacio.desktop`, and `<prefix>/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg`. If the binary directory is not on `PATH` and `--no-modify-path` is not passed, the installer appends a guarded block with a fixed marker to the user's shell rc file (`~/.bashrc` or `~/.zshrc`), avoiding duplicate entries. If no rc file or known shell is found, it prints the export line to run. Shell rc edits never touch files inside notebooks.

### 4. Tag-triggered release workflow with separate publish job

`.github/workflows/release.yml` runs on `v*` tags. It checks the tag matches the `Cargo.toml` package version, builds `--release` on `ubuntu-26.04` and `ubuntu-26.04-arm` with GTK/libadwaita development packages installed from Ubuntu repositories, packages and checksums each archive, and uploads them as workflow artifacts. A single dependent publish job downloads all artifacts and creates or updates the GitHub Release with `gh`, avoiding concurrent release creation from matrix jobs.

### 5. One-line URL uses the repository raw script

The documented command fetches `install.sh` from `https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh` and pipes it to `bash`. This needs no infrastructure beyond the GitHub repository and releases. Pinning a version is supported through the installer argument rather than a separate script URL.

## Architecture

```mermaid
classDiagram
  class ReleaseWorkflow {
    +onTag(v*)
    +validateVersion(Cargo.toml)
    +buildMatrix(ubuntu-26.04, ubuntu-26.04-arm)
    +package(arch)
    +publishRelease()
  }
  class ReleaseArchive {
    +binary
    +desktopEntry
    +icon
    +LICENSE
    +sha256
  }
  class Installer {
    +parseOptions()
    +detectPlatform()
    +downloadAndVerify()
    +installFiles()
    +updatePath()
  }
  class DesktopTemplate {
    Exec=cartapacio
  }
  class XdgTarget {
    +bin/cartapacio
    +share/applications/*.desktop
    +share/icons/hicolor/scalable/apps/*.svg
  }

  ReleaseWorkflow --> ReleaseArchive : produces
  ReleaseArchive --> Installer : consumed via HTTPS
  Installer --> DesktopTemplate : rewrites Exec
  Installer --> XdgTarget : installs atomically
```

The workflow owns packaging (single responsibility), the archive is the single contract between build and install (DRY), and the installer composes standard shell tools without parsing JSON or duplicating desktop metadata (KISS). The desktop template is the single source of launcher fields shared by release archives and the installer.

## Risks / Trade-offs

- **Remote script execution** -> Document that the script comes from the repository's `main` branch, verify downloaded archives with SHA-256, and allow pinned versions for reproducibility. Signing/attestations can be added later without changing the interface.
- **Runtime library compatibility** -> Releases are built on Ubuntu 26.04 and dynamically link its GTK4/libadwaita, matching the documented target. The installer checks for the required shared libraries and prints an apt hint if missing.
- **GitHub release absent** -> The latest-release URL fails clearly with a message when no release has been tagged yet; README explains publishing a tag.
- **Shell rc differences** -> PATH automation covers bash and zsh and always prints manual instructions; `--no-modify-path` provides an escape hatch for containers and managed shells.
- **ARM runner cost/availability** -> Ubuntu 26.04 arm64 hosted runners are used; if unavailable, the x86_64 job still publishes independently. Both architectures use the same workflow logic.

## Refactoring

After implementation, review `install.sh` and `.github/workflows/release.yml` to remove duplicated path/URL logic, ensure the desktop template has one source of truth, and simplify helper functions without changing behavior. Then run the strict verification commands.
