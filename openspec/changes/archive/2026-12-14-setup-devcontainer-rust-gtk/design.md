# Design

## Context

See `proposal.md` for motivation and the SOLID/DRY/KISS design diagrams. The repository contains the devcontainer (`.devcontainer/Dockerfile` and `devcontainer.json`), the Cargo skeleton in `Cargo.toml` and `src/main.rs`, the documentation in `README.md`, and the OpenSpec and Dependabot configuration.

The development host runs Ubuntu 26.10 with GNOME on Wayland (`XDG_SESSION_TYPE=wayland`, `WAYLAND_DISPLAY=wayland-0`, `XDG_RUNTIME_DIR=/run/user/1000`) and user UID 1000. The container uses the Ubuntu 26.04 (`resolute`) image, which is the application's target version. The host user runtime contains the Wayland socket, the D-Bus session bus, and the XWayland authentication file.

## Goals / Non-Goals

**Goals:**

- Build and link the app against Ubuntu 26.04's GTK4/libadwaita libraries without installing anything extra on the target desktop.
- Run the app from the container, displaying its window on the host GNOME desktop through Wayland.
- Have OpenCode and OpenSpec available inside the container in any shell.
- Leave a minimal, verifiable Rust skeleton with strict linters as the foundation for Cartapacio.

**Non-Goals:**

- Packaging as `.deb`, Flatpak, or a static binary.
- GPU acceleration or audio support inside the container.
- Cartapacio product features, automated UI tests, or CI.
- Compatibility with macOS/Windows hosts or remote Docker without adjustments.

## Decisions

### Custom image with a Dockerfile and the existing Rust feature

Create `.devcontainer/Dockerfile` with `FROM mcr.microsoft.com/devcontainers/base:resolute` and keep the `ghcr.io/devcontainers/features/rust:1` feature in `devcontainer.json`, removing the `x86_64-unknown-redox` and `x86_64-unknown-uefi` targets and keeping `rust-analyzer`, `rust-src`, `rustfmt`, and `clippy`. Replace `"image"` with `"build": { "dockerfile": "Dockerfile" }`.

Packages installed with `apt-get --no-install-recommends`:

- Build tools: `build-essential`, `pkg-config`.
- GNOME: `libgtk-4-dev`, `libadwaita-1-dev`, `libglib2.0-dev`.
- Presentation: `adwaita-icon-theme`, `fonts-cantarell`.
- Software rendering: `libegl1`, `libgl1-mesa-dri`.
- Network/download for installers: `ca-certificates`, `curl`, `tar`.

*Alternative rejected:* installing libraries via `postCreateCommand`; that would make startup slower and less reproducible than an image layer.

### OpenCode and OpenSpec installed as the `vscode` user

Both installers run in the `Dockerfile` as the `vscode` user, using the requested official commands:

- OpenCode: `curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path`, which installs to `/home/vscode/.opencode/bin`.
- OpenSpec: `curl -fsSL https://openspec.dev/cli/install.sh | sh`, which installs to `/home/vscode/.local/bin`.

Then, as `root`, symlinks are created at `/usr/local/bin/opencode` and `/usr/local/bin/openspec` so they are available in non-interactive shells without depending on `.bashrc`. Both are self-contained binaries; they do not require Node.js.

*Alternatives rejected:* installing them in `postCreateCommand` (they are lost on recreate and require network on every start) or as `root` (they end up in `/root` and `vscode` cannot see them). The installers default to the latest version; if strict reproducibility is needed, versions can be pinned with `--version` / `OPENSPEC_VERSION`.

### Graphical access through Wayland by mounting the host runtime

In `devcontainer.json`, `${localEnv:XDG_RUNTIME_DIR}` is mounted at `/run/user/1000` and `containerEnv` defines:

- `XDG_RUNTIME_DIR=/run/user/1000`
- `WAYLAND_DISPLAY=${localEnv:WAYLAND_DISPLAY}`
- `DISPLAY=${localEnv:DISPLAY}`
- `DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus`

The container user (`vscode`) has UID 1000, matching the host user, so it can connect to the sockets. This also exposes the host D-Bus session bus, enabling `GtkApplication`, `dconf`, and portals; this is a decision explicitly accepted for this local development environment. On hosts with AppArmor enabled, the `docker-default` profile denies D-Bus calls, so `runArgs` adds `--security-opt apparmor=unconfined`; the container is trusted and the Dev Containers CLI also adds `seccomp=unconfined` and `SYS_PTRACE` by default.

*Alternatives rejected:* X11/XWayland with `xhost` (requires extra authentication and does not use native Wayland); VNC/noVNC (adds a display server and worsens the experience); mounting only the `wayland-0` socket (more isolated, but without D-Bus or portals).

### Software rendering by default

`/dev/dri` is not exposed initially to avoid `render`/`video` GID mismatches between host and container. Mesa and EGL are installed for software rendering; if GTK cannot initialize GL, `GSK_RENDERER=cairo` is used as the fallback environment variable.

*Alternative considered:* `runArgs` with `--device=/dev/dri` and `--group-add`; this remains an optional improvement if performance requires it.

### `gtk4-rs` and `libadwaita` directly, linked against the system

The app uses the `gtk4` and `libadwaita` crates directly (without Relm4 or Blueprint), with version features aligned to the versions reported by `pkg-config --modversion gtk4 libadwaita-1` inside the 26.04 image. Dependency requirements stay loose (`gtk4` 0.11 and `libadwaita` 0.9) so compatible updates are picked up automatically. Lock files (`Cargo.lock` and `.devcontainer/devcontainer-lock.json`) are generated during builds and ignored, avoiding duplicated dependency metadata. Linking is dynamic against system libraries; Flatpak and library bundling are not used.

The skeleton consists of a Cargo package `cartapacio` with `src/main.rs` creating an `adw::Application` with a provisional identifier and an `adw::ApplicationWindow` with `adw::ToolbarView`/`adw::HeaderBar` and placeholder content. The UI is initially written in Rust; `blueprint-compiler` is not added until needed.

*Alternatives rejected:* Relm4 (adds another layer and a possible Blueprint toolchain without need for the skeleton); Iced/Slint (do not use native GTK/libadwaita).

### Strict versioned linters

Quality is configured in the repository, not only on the command line:

- `rustfmt.toml` sets edition 2024 and Unix newlines so formatting is deterministic.
- `Cargo.toml` includes `[lints.rust]` with `unsafe_code = "forbid"` and `[lints.clippy]` with the `all`, `pedantic`, and `nursery` groups set to `deny`.
- Verification commands are `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo build`, and `openspec validate --all --strict`, documented in `README.md`.

*Alternatives rejected:* relying only on `cargo clippy -- -D warnings` without versioned configuration (easy to skip and relax); adding external linters for YAML or Dockerfile (no toolchain is installed and it would increase complexity without a current need, contrary to KISS). Strict OpenSpec validation covers the planning artifacts.

### Final refactoring of the change

When implementation finishes, before considering the change complete, the modified code is reviewed and refactored to simplify it without altering the specified behavior: duplication, unnecessary abstractions, and accidental complexity are removed. Then all strict checks and the functional window verification are rerun.

*Alternative rejected:* postponing refactoring to a later change; that would accumulate debt and separate simplification from the checks that validate it.

### Verification strategy

Inside the container: `pkg-config --modversion gtk4 libadwaita-1`, `opencode --version`, `openspec --version`, `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo build`, `openspec validate --all --strict`, `ldd target/debug/cartapacio`, and `cargo run` with visual verification of the window on the host and closing it with status code 0. Visual verification is manual; the rest are reproducible commands.

## Risks / Trade-offs

- **The container accesses the host D-Bus bus and Wayland session** → Accepted for trusted local development; do not mount `docker.sock` or unnecessary credentials. If isolation is required, switch to mounting only the Wayland socket.
- **The mount assumes a local Linux host, Wayland, and UID 1000** → Document the requirement; if the UID differs, adjust the target path and variables or use `updateRemoteUserUID`.
- **The installers download the latest version** → A rebuild may update OpenCode/OpenSpec; pin versions if that becomes necessary.
- **OpenCode requires a modern x86_64 CPU (SSE4.2/POPCNT) and connectivity** → The installer fails with a clear message on unsupported hosts; building the container requires network access for apt, Rust, and the installers.
- **Crate versions may differ from system library versions** → Check `pkg-config` in the image and build the skeleton early to detect incompatibilities.
- **GL rendering failures without a GPU** → Use `GSK_RENDERER=cairo`; optionally expose `/dev/dri` with matching groups.
- **The window cannot be verified automatically in this environment** → Documented manual verification; future CI could use a headless compositor.
- **Clippy's `pedantic` and `nursery` groups may add warnings in new Rust versions** → Rules are versioned in `Cargo.toml`; fix the warning or pin the toolchain if necessary.

## Migration Plan

New project with no prior code to migrate. The implementation adds the container files, Cargo skeleton, and linter configuration; to roll back, delete the new files and restore `.devcontainer/devcontainer.json`. After implementing, rebuild the container and run the strict verification checklist.
