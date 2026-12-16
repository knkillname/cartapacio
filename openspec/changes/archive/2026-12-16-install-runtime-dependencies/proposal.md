# Proposal

## Why

The one-line installer currently aborts when GTK 4 or libadwaita runtime libraries are absent, forcing users to run a separate `sudo apt install` command before installing Cartapacio. On a minimal Ubuntu 26.04 system this breaks the promised single-command installation flow.

## What Changes

- Make `install.sh` install missing `libgtk-4-1` and `libadwaita-1-0` runtime packages automatically with `apt-get`, using `sudo` when the installer is not run as root, then re-check the libraries before continuing.
- Add `--no-install-deps` to keep the previous behavior of failing with the manual apt command when automatic installation is unwanted.
- Keep the existing clear error and manual apt hint when `apt-get`/`sudo` is unavailable, dependency installation fails, or `--no-install-deps` is passed; no release files are written in that case.
- Document automatic dependency installation and the opt-out flag in `README.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-installer`: install missing GTK/libadwaita runtime packages automatically during one-line installation, with an opt-out flag and clear failure guidance.

## Impact

- Updates `install.sh` and `README.md`.
- Adds an OpenSpec delta for `release-installer`; no Rust source, release workflow, archive format, or application runtime dependency changes.
- Running the installer on a system missing the libraries may invoke `apt-get` through `sudo` and require administrator authentication, which is why `--no-install-deps` is provided.

## Design overview

```mermaid
flowchart LR
  Start["install.sh"] --> Check{"GTK/libadwaita present?"}
  Check -->|"yes"| Download["Download + verify release"]
  Check -->|"no, auto install"| Apt["apt-get install runtime packages"]
  Apt --> Verify{"Libraries now present?"}
  Verify -->|"yes"| Download
  Verify -->|"no"| Fail["Clear error + manual apt hint"]
  Check -->|"no, --no-install-deps"| Fail
```
