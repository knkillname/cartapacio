# Proposal

## Why

On Ubuntu systems that restrict unprivileged user namespaces (`kernel.apparmor_restrict_unprivileged_userns=1`), launching a user-local Cartapacio install from the GNOME application grid aborts with Electron's `setuid_sandbox_host` fatal error because `~/.local/lib/cartapacio/chrome-sandbox` is user-owned and cannot be SUID root. The `.deb` and RPM already install system sandbox integration, but `install/install-linux.sh` did not.

## What Changes

- Make `install/install-linux.sh` detect the AppArmor user-namespace restriction, generate a per-user AppArmor profile attached to `<prefix>/lib/cartapacio/cartapacio` with `userns,`, and install/reload it through `sudo` when running interactively.
- Skip the profile prompt without prompting in non-interactive installs, reuse an already matching profile without asking again, and warn without aborting installation when profile installation fails.
- Add installer regression tests for profile generation/loading, repeated installs, non-interactive behavior, and failure handling.
- Update gettext template and all shipped catalogs for the new installer messages.
- Document the behavior in `README.md`, `docs/installation.md`, development docs, specs, coverage, and `CHANGELOG.md`.

## Capabilities

### Modified Capabilities

- `release-installer`: add user-local AppArmor sandbox profile generation, interactive `sudo` installation, non-interactive skip, idempotent profile reuse, and non-fatal failure guidance.

## Impact

- `install/install-linux.sh`
- `po/cartapacio.pot`, `po/{es,fr,de,pt_BR,it}/LC_MESSAGES/cartapacio.po`
- `tests/electron/scenario-install-installer.test.ts`
- `openspec/specs/release-installer/spec.md`, `openspec/coverage.yaml`
- `CHANGELOG.md`, `README.md`, `docs/installation.md`, `docs/development.md`, `docs/development/spec-parity.md`
