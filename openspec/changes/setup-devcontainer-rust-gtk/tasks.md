# Tasks

## 1. Development container

- [x] 1.1 Create `.devcontainer/Dockerfile` based on `mcr.microsoft.com/devcontainers/base:resolute` with `build-essential`, `pkg-config`, `libgtk-4-dev`, `libadwaita-1-dev`, `libglib2.0-dev`, `adwaita-icon-theme`, `fonts-cantarell`, `libegl1`, `libgl1-mesa-dri`, `ca-certificates`, `curl`, and `tar`, cleaning the apt cache; verify with `docker build -t cartapacio-dev .devcontainer` and `docker run --rm cartapacio-dev pkg-config --modversion gtk4 libadwaita-1`.
- [x] 1.2 In the same `Dockerfile`, install OpenCode and OpenSpec as the `vscode` user with the official installers (`--no-modify-path` for OpenCode) and create links in `/usr/local/bin`; verify with `docker run --rm cartapacio-dev sh -c 'opencode --version && openspec --version'` (non-interactive shell).
- [x] 1.3 Update `.devcontainer/devcontainer.json` to build from the `Dockerfile`, keep the Rust feature without the `redox`/`uefi` targets, mount `${localEnv:XDG_RUNTIME_DIR}` at `/run/user/1000`, and define `XDG_RUNTIME_DIR`, `WAYLAND_DISPLAY`, `DISPLAY`, and `DBUS_SESSION_BUS_ADDRESS`; verify by rebuilding the devcontainer and checking that the Wayland socket and D-Bus bus exist under `/run/user/1000`.
- [x] 1.4 Create `README.md` with the host requirements (Linux, Wayland, UID 1000), how to rebuild the container, and how to check the Wayland socket; verify that the documented commands match those executed in 1.3.

## 2. Rust application skeleton

- [x] 2.1 Initialize the `cartapacio` Cargo package at the root and add `gtk4` and `libadwaita` with features compatible with the versions returned by `pkg-config --modversion gtk4 libadwaita-1`; verify with `cargo metadata --format-version 1` and `cargo fetch` inside the container.
- [x] 2.2 Implement `src/main.rs` with a provisional-ID `adw::Application` and an `adw::ApplicationWindow` containing `adw::ToolbarView`, `adw::HeaderBar`, and placeholder content; verify with `cargo build` and by manually checking that `cargo run` displays the window on the host desktop and that closing it exits the process with status code 0.
- [x] 2.3 Apply formatting and fix Clippy warnings; verify with `cargo fmt --check` and `cargo clippy -- -D warnings` inside the container.
- [x] 2.4 Add build and run instructions (`cargo build`, `cargo run`) to `README.md`; verify that the documented commands work as written from the project root.

## 3. Integration verification

- [x] 3.1 Run the app from the container with `cargo run` and confirm that the window appears on the host GNOME desktop through Wayland; also verify `test -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"` and that a D-Bus user operation (for example, listing the bus with `busctl --user list` or checking `/run/user/1000/bus`) works.
- [x] 3.2 Check dynamic linking with `ldd target/debug/cartapacio` and verify that `libgtk-4` and `libadwaita-1` resolve from system paths, with no libraries bundled in the project.
- [x] 3.3 Test the software-rendering fallback by running the app without `/dev/dri` and, if the GL renderer fails, with `GSK_RENDERER=cairo cargo run`; verify that the window is displayed correctly.

## 4. Strict linters and final refactoring

- [x] 4.1 Create `rustfmt.toml` (edition 2024 and Unix newlines), add strict lints to `Cargo.toml` (`[lints.rust] unsafe_code = "forbid"` and `[lints.clippy]` with `all`, `pedantic`, and `nursery` set to `deny`), and update `README.md` with the strict verification commands (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo build`, and `openspec validate --all --strict`); verify that all of them exit with status code 0 inside the container.
- [x] 4.2 Refactor `src/main.rs` to simplify window construction without altering the specified behavior; verify by rerunning `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo build`, and `openspec validate --all --strict`, and by checking that the window still appears on the host and closes with status code 0.
