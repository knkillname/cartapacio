# Tasks

## 1. Notebook configuration core

- [x] 1.1 Add the loose `toml = "1"` dependency in `Cargo.toml` and create `src/notebook_config.rs` (exported from `src/lib.rs`) with `CONFIG_FILE_NAME`, `NotebookConfig`, `NotebookConfigError`, `config_path`, `parse_config`, `load_config`, normalization/validation of relative `initial_page` paths with optional `.md`, and `create_default_config` using create-new semantics plus a commented default template; add unit tests and a rustdoc example covering valid paths, nested paths, `.md` omission, malformed TOML, invalid types/paths, absent files, existing-file preservation, and config-file exclusion from page scans, then verify with `cargo test notebook_config` and `cargo test --doc`.
- [x] 1.2 Integrate configuration loading into `ShellUi::open_initial_page` in `src/app/pages.rs` so a configured existing/readable page opens first, implicit configured pages open as Edit drafts, missing/unreadable configured pages show a toast and fall back to the existing namesake flow, and malformed/unreadable configuration shows a toast and uses defaults without modifying the file; verify with `cargo test app notebook_config`.
- [x] 1.3 Update `ShellUi::open_selected_folder` for the **New Notebook…** flow to create the default `cartapacio.toml` when missing, preserve an existing file, show a toast without blocking notebook opening on failure, and leave existing notebooks using **Open Notebook…** untouched; add focused tests where possible and verify with `cargo test app notebook_config`.

## 2. Verification and final documentation update

- [x] 2.1 Run the strict verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify every command exits 0.
- [x] 2.2 Update `docs/user-guide/notebooks.md` to document `cartapacio.toml`, the `initial_page` syntax and relative-path rules, new-notebook default creation, fallback/toast behavior, and that the file is never created for existing notebooks on open; refresh its `updated` timestamp, verify with `cargo test --test docs_cartapacio`, and record that no additional documentation pages require updates.

## 3. Refactoring

- [x] 3.1 Refactor the configuration parsing/validation and initial-page fallback flow to remove duplication and keep modules simple without altering specified behavior, then re-run the strict verification gate and verify every command exits 0.
