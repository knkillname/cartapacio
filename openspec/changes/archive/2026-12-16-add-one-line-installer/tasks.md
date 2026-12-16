# Tasks

## 1. Release packaging and automation

- [x] 1.1 Add `packaging/io.github.cartapacio.Cartapacio.desktop` with the application id, name, icon, categories, and a valid default `Exec=cartapacio`; verify the file follows the Desktop Entry specification.
- [x] 1.2 Add `.github/workflows/release.yml` triggered by `v*` tags that validates the tag against `Cargo.toml`, builds release binaries on Ubuntu 26.04 for `x86_64` and `aarch64` with GTK/libadwaita development packages, packages tarballs containing the binary, desktop entry, icon, and `LICENSE`, generates `.sha256` files, and publishes all assets in a single release job; verify the YAML parses with `ruby -e 'require "yaml"; YAML.load_file(".github/workflows/release.yml")'` or an equivalent parser.

## 2. One-line installer

- [x] 2.1 Add `install.sh` supporting `wget`/`curl` downloads, Linux `x86_64`/`aarch64` detection, latest and `--version` release URLs, SHA-256 verification, temp-directory cleanup, `--prefix`, `--no-modify-path`, atomic installation of binary/desktop/icon, runtime library check, and idempotent PATH guidance; verify syntax with `bash -n install.sh`.
- [x] 2.2 Exercise `install.sh` against a local fake release served over HTTP with `--prefix` and `--no-modify-path`, verifying installed files, absolute desktop `Exec` path, and checksum failure cleanup; verify with a temporary test script outside the repository.

## 3. Documentation and OpenSpec

- [x] 3.1 Update `README.md` Quick Start with one-line `wget` and `curl` installation, install options, runtime requirements, and release publishing instructions; verify links and commands reference the actual script path and asset names.
- [x] 3.2 Archive the `release-installer` delta spec into main specs and run `openspec validate --all --strict`; verify all checks pass.

## 4. Refactoring

- [x] 4.1 Review `install.sh` and `.github/workflows/release.yml` to remove duplicated logic, keep metadata single-sourced, and simplify helpers without changing behavior, then run the full verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify all commands exit 0.
