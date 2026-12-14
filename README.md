# Cartapacio

Desktop application for Ubuntu 26.04 written in Rust with GTK4 and libadwaita.

## Development environment

The project is developed inside a devcontainer based on Ubuntu 26.04 that includes Rust, the GTK4/libadwaita build dependencies, OpenCode, OpenSpec, and access to the host Wayland graphical session.

### Host requirements

- Linux with a GNOME Wayland session (`WAYLAND_DISPLAY` set).
- User with UID 1000 (the container's `vscode` user also uses UID 1000).
- Docker and, optionally, VS Code with the Dev Containers extension or the `@devcontainers/cli` CLI.
- Host `XDG_RUNTIME_DIR` (usually `/run/user/1000`) containing the Wayland socket and the D-Bus session bus.

The container bind-mounts the entire `${XDG_RUNTIME_DIR}` at `/run/user/1000`, giving it access to the host user's Wayland session and D-Bus session bus. To allow D-Bus calls when AppArmor is enabled, the container starts with `--security-opt apparmor=unconfined`. This is intended for trusted local development; do not use it with untrusted code.

### Rebuild the container

In VS Code, run `Dev Containers: Rebuild Container`. From a terminal:

```bash
npx --yes @devcontainers/cli up --workspace-folder . --remove-existing-container
```

### Check Wayland and D-Bus

```bash
npx --yes @devcontainers/cli exec --workspace-folder . sh -c 'test -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" && echo "wayland_socket_ok"; test -S /run/user/1000/bus && echo "dbus_socket_ok"'
```

It must print `wayland_socket_ok` and `dbus_socket_ok`.

## Build and run

Inside the container, from the project root:

```bash
cargo build
cargo run
```

`cargo run` opens the application's GTK4/libadwaita window on the host desktop.

### Strict checks

Formatting and lint configuration is versioned in `rustfmt.toml` and `Cargo.toml`. Inside the container, from the project root:

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo build
openspec validate --all --strict
```

All commands must exit with status code 0.
