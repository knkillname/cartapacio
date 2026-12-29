# Design

## Context

Ubuntu 24.04+/26.04 sets `kernel.apparmor_restrict_unprivileged_userns=1`. Electron tries its SUID sandbox helper when present; a user-local `chrome-sandbox` cannot be root-owned `4755`, so GNOME-launched instances abort with `setuid_sandbox_host.cc:172`. The system `.deb` solves this with an AppArmor `userns` profile and setuid helper, while the one-line installer is user-local and previously had no sandbox integration.

## Decisions

- Generate an AppArmor profile at `/etc/apparmor.d/io.github.cartapacio.Cartapacio-user` attached to `<prefix>/lib/cartapacio/cartapacio` with `flags=(unconfined)`, `userns,`, and `include <abstractions/base>`, matching the packaged profile semantics.
- Install/reload it with `install` and `apparmor_parser -r` only when the restriction is active and `apparmor_parser` is available. Use `sudo` interactively when not root; non-interactive runs skip silently and never hang.
- Avoid repeated `sudo` prompts by comparing the generated profile with the existing profile file.
- On failure/cancelled `sudo`, keep the app files and print a localized warning pointing to rerunning the installer from a terminal or using the Debian package.
- Keep test seams (`CARTAPACIO_APPARMOR_RESTRICT_FILE`, `CARTAPACIO_APPARMOR_PROFILE_DIR`, `CARTAPACIO_APPARMOR_PARSER`, `CARTAPACIO_SUDO`) so installer tests exercise the flow without root or host changes.

```mermaid
flowchart LR
  Install[Install app bundle] --> Restrict{apparmor_restrict_unprivileged_userns = 1?}
  Restrict -->|no| Done[Finish installation]
  Restrict -->|yes| Match{Profile matches existing?}
  Match -->|yes| Done
  Match -->|no| Prompt{Interactive?}
  Prompt -->|no| Done
  Prompt -->|yes| Sudo[sudo install + apparmor_parser -r]
  Sudo -->|ok| Done
  Sudo -->|fail| Warn[Warn without aborting] --> Done
```

KISS: one generated profile and two commands; no daemon or root-owned SUID helper in a user-writable directory. DRY: profile semantics mirror `packaging/apparmor/io.github.cartapacio.Cartapacio`; one warning helper. SOLID: installer owns platform integration, and test seams keep root-dependent commands injectable.

## Risks / Trade-offs

- [Installer asks for sudo on restricted Ubuntu hosts] → Only on interactive terminals and only when the matching profile is absent; non-interactive/CI installs skip.
- [Custom prefix changes binary path] → The generated profile embeds the resolved `<prefix>/lib/cartapacio/cartapacio` path and is regenerated when it differs.
- [Profile install fails or sudo is declined] → Installation remains usable from a terminal; warning explains how to retry or install the `.deb`.
- [User-local profile leaves `/etc/apparmor.d` file after uninstall] → Harmless orphan profile; no file access is granted beyond `userns` for the exact binary path.
