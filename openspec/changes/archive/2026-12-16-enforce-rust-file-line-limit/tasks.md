# Tasks

## 1. Add the repository line-budget lint

- [x] 1.1 Add `tests/source_file_length.rs` that recursively checks every repository `.rs` file outside `.git/`, `target/`, and `tmp/`, fails when any file exceeds 1000 lines, and reports each offending path and line count.
- [x] 1.2 Verify `cargo test --test source_file_length` passes once all repository Rust files stay within the limit.

## 2. Split overlength source files

- [x] 2.1 Extract `src/links.rs` tests into `src/links/tests.rs` and keep link resolution, history, and rewriting in `src/links.rs`.
- [x] 2.2 Split `src/notebook.rs` into scanning/shared types, `manage` mutation operations, `paths` validation helpers, and `tests` while preserving public exports.
- [x] 2.3 Split `src/app.rs` into widgets, connections, page workflows, shell controls, and tests while preserving behavior and module documentation.
- [x] 2.4 Verify every `.rs` file is at or below 1000 lines and that `cargo check --all-targets --all-features` succeeds.

## 3. Documentation and OpenSpec

- [x] 3.1 Document the 1000-line rule in `README.md` and `AGENTS.md`, add the requirement to `openspec/specs/app-shell/spec.md`, and archive this change.
- [x] 3.2 Run the full strict verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify all commands exit 0.

## 4. Refactoring

- [x] 4.1 Remove unused imports and unnecessary visibility qualifiers introduced by the split, keep module docs concise, and re-run the strict verification gate to confirm all commands exit 0.
