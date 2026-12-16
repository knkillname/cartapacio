# Tasks

## 1. Installer runtime dependency handling

- [x] 1.1 Refactor `install.sh` library detection into a missing-library helper and add `ensure_runtime_libraries` that installs `libgtk-4-1` and `libadwaita-1-0` with `apt-get` (root or `sudo`) when libraries are missing, re-checks the libraries, and preserves the manual apt hint on opt-out or failure; add the `--no-install-deps` option and verify `bash -n install.sh`.
- [x] 1.2 Exercise `install.sh` with simulated missing libraries and a fake `ldconfig`/`apt-get`/`sudo` PATH to verify automatic installation, `--no-install-deps` failure, and that no release files are written on failure; verify with temporary test scripts outside the repository.

## 2. Documentation and OpenSpec

- [x] 2.1 Update `README.md` to document automatic runtime dependency installation and the `--no-install-deps` option; verify the Quick Start commands still match the installer.
- [x] 2.2 Archive the `release-installer` delta spec into main specs and run `openspec validate --all --strict`; verify all checks pass.

## 3. Refactoring

- [x] 3.1 Review `install.sh` to keep dependency detection, package installation, and manual guidance helpers small and non-duplicated without changing behavior, then run the full verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify all commands exit 0.
