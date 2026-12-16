# Design

## Context

`install.sh` already checks `ldconfig -p` for `libgtk-4.so.1` and `libadwaita-1.so.0`, but `check_runtime_libraries` exits with an apt command instead of installing the packages. The installer runs non-interactively from a `wget`/`curl` pipe and must not read standard input because the script itself arrives on stdin. The target platform is Ubuntu 26.04, where the runtime package names are `libgtk-4-1` and `libadwaita-1-0`.

## Goals / Non-Goals

**Goals:**

- Install missing runtime packages automatically before downloading the release.
- Work both as a regular user (via `sudo`) and as root.
- Re-verify the shared libraries after package installation.
- Provide `--no-install-deps` and preserve actionable manual instructions on any failure.
- Never consume the installer's piped stdin.

**Non-Goals:**

- No support for non-apt package managers or non-Debian distributions.
- No automatic reboot, user-group changes, or desktop-session restart.
- No changes to the release workflow, release assets, or application dependencies.

## Decisions

### 1. Detect missing libraries, then run one apt command path

Refactor library detection into a helper that prints missing library sonames. `ensure_runtime_libraries` collects them; if none are missing it returns immediately without touching `apt-get`. When missing, it prints the packages to install and runs `apt-get update` followed by `apt-get install -y --no-install-recommends libgtk-4-1 libadwaita-1-0`. For non-root users it prefixes the command with `sudo env DEBIAN_FRONTEND=noninteractive`; as root it runs `env DEBIAN_FRONTEND=noninteractive apt-get` directly. After installation it checks the libraries again and fails if they still cannot be loaded.

### 2. Fail safely with the existing manual hint

If `--no-install-deps` is passed, `apt-get` is unavailable, `sudo` is unavailable for a non-root user, or either apt command fails, the installer exits non-zero with the missing libraries and `sudo apt install libgtk-4-1 libadwaita-1-0`. This happens before downloading or writing any files, so the system and any previous Cartapacio installation remain untouched. `apt-get` output is not redirected so authentication prompts and package errors remain visible.

### 3. No stdin consumption

The installer never invokes `read` or an interactive prompt; `apt-get` uses `-y` and `DEBIAN_FRONTEND=noninteractive`. `sudo` obtains any password from its controlling terminal, not from the piped script, and fails with the manual instruction when no terminal is attached.

## Design

```mermaid
classDiagram
  class Installer {
    +parseOptions()
    +ensureRuntimeLibraries()
    +downloadAndVerify()
    +installFiles()
  }
  class LibraryCheck {
    +missingRuntimeLibraries()
  }
  class AptInstaller {
    +runAptGet(packages)
  }
  class ErrorGuidance {
    +manualAptHint()
  }

  Installer --> LibraryCheck : detects missing sonames
  Installer --> AptInstaller : installs only when missing
  Installer --> ErrorGuidance : on opt-out or failure
```

The detection, package installation, and error guidance have separate responsibilities (single responsibility), the package list lives once in the installer (DRY), and the flow reuses the existing release installation path without adding configuration or new services (KISS).

## Risks / Trade-offs

- **Password prompt in piped install** -> `sudo` may ask for a password on the controlling terminal; without a terminal it fails cleanly with the manual command. `--no-install-deps` avoids sudo entirely.
- **Package names change on future Ubuntu releases** -> README states the Ubuntu 26.04 target; apt failure reports the manual command and leaves files untouched.
- **Network or apt metadata issues** -> `apt-get update` may fail; the installer aborts before downloading Cartapacio and prints guidance.

## Refactoring

Keep library detection and apt invocation in small helpers with one package list, then run the strict verification gate and the installer smoke tests, including a simulated missing-library flow.
