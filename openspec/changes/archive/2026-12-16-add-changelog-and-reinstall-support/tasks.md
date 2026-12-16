# Tasks

## 1. Changelog

- [x] 1.1 Add `CHANGELOG.md` following Keep a Changelog and Semantic Versioning with `Unreleased`, `0.1.1`, and `0.1.0` sections, categorized changes, and comparison links for `knkillname/cartapacio`; verify headings, dates, and links match the repository tags.
- [x] 1.2 Link `CHANGELOG.md` from the release section of `README.md`; verify the relative link resolves.

## 2. Same-version reinstallation

- [x] 2.1 Document and enforce in `install.sh`, `README.md`, and the `release-installer` spec that rerunning the installer replaces the binary, desktop entry, and icon even when the requested version is unchanged; verify `bash -n install.sh`.
- [x] 2.2 Exercise `install.sh` twice against the same local release archive with a corrupted installed binary and verify the second run replaces all artifacts, preserves user data, and leaves no temporary files; verify with a temporary test script outside the repository.

## 3. OpenSpec and verification

- [x] 3.1 Archive the `release-installer` delta spec into the main specs and run `openspec validate --all --strict`; verify all checks pass.

## 4. Refactoring

- [x] 4.1 Review `install.sh`, `CHANGELOG.md`, and `README.md` to keep update/reinstall wording consistent without duplicated rationale, then run the full verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify all commands exit 0.
