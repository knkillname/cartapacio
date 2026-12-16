# Tasks

## 1. Update-aware installer

- [x] 1.1 Add existing-installation detection and update status messages to `install.sh` so rerunning the installer against a prefix with Cartapacio files reports an in-place update while reusing the existing download, checksum, and atomic replacement flow; verify `bash -n install.sh`.
- [x] 1.2 Ensure temporary replacement files are cleaned up when the installer exits early and that failed downloads, checksums, or dependency checks leave existing binary, desktop entry, and icon content untouched; verify with temporary shell tests outside the repository.

## 2. Documentation and OpenSpec

- [x] 2.1 Update `README.md` to state that rerunning the install command updates an existing Cartapacio installation while preserving notebooks, preferences, and shell configuration; verify commands and option descriptions remain accurate.
- [x] 2.2 Archive the `release-installer` delta spec into the main specs and run `openspec validate --all --strict`; verify all checks pass.

## 3. Refactoring

- [x] 3.1 Refactor `install.sh` to keep target paths, existing-installation detection, temporary-file cleanup, and result reporting simple and non-duplicated without changing behavior, then run the full verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify all commands exit 0.
