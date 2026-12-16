# Tasks

## 1. Core initial-page matching

- [x] 1.1 Add `Notebook::initial_page_base` in `src/notebook.rs` to resolve the top-level page matching the notebook folder name exactly, by slugified folder name, or by slugifying the page name, including implicit directory pages; add unit tests in `src/notebook/tests.rs` covering exact, slugged, implicit, missing, and case/slug fallback cases, then verify with `cargo test notebook`.

## 2. Shell initial-page opening flow

- [x] 2.1 Update `ShellUi::apply_notebook` in `src/app/pages.rs` to open the resolved initial page after installing a notebook, open matching existing content pages in Read view and implicit directory drafts in Edit view with title focus, create a missing top-level page titled with the notebook folder name via `create_note`, rescan, open it in Edit view with title focus, and show a toast with the normal placeholder on creation failure; verify with `cargo test app notebook` and a manual `GSK_RENDERER=cairo cargo run` check for existing, missing, implicit, empty/new, and restored notebooks.

## 3. Verification and final documentation update

- [x] 3.1 Run the strict verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify every command exits 0.
- [x] 3.2 Update the user guide (`docs/user-guide/notebooks.md`) to describe opening the namesake initial page, creating it in Edit mode when missing, implicit draft behavior, and the fallback placeholder, refresh its `updated` timestamp, verify links with `cargo test --test docs_cartapacio`, and record that no additional documentation page updates are required.

## 4. Refactoring

- [x] 4.1 Refactor the initial-page matching and shell open flow to remove duplication and keep responsibilities clear without altering specified behavior, then re-run the strict verification gate and verify every command exits 0.
