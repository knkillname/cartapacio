# Tasks

## 1. Crate and library documentation

- [x] 1.1 Add crate-level `//!` documentation to `src/lib.rs` with a library overview and intra-doc links to modules, add `//!` overviews to every library module, and verify `cargo doc --no-deps --document-private-items` lists all modules with overview text
- [x] 1.2 Enable `missing_docs` for the library crate with the narrowest necessary exemption for `test_support`, document all public structs, enums, fields, constants, functions, and methods across `src/*.rs`, and verify `cargo clippy --all-targets --all-features -- -D warnings` passes
- [x] 1.3 Document non-public types, helpers, and non-trivial algorithms in `note`, `notebook`, `markdown`, `preview`, `links`, `tasks`, `journal`, and `state` with concise doc or inline comments covering intent, invariants, and boundary assumptions, and verify the explanations match the implementation during review
- [x] 1.4 Add self-contained runnable doc examples for representative note serialization/parsing, task extraction, link resolution, and state path resolution workflows, and verify they execute successfully with `cargo test --doc`

## 2. UI module documentation

- [x] 2.1 Add `//!` overviews and comments for non-obvious state, callback, sidebar, preview, task, and accessibility helpers in `src/main.rs`, `src/app.rs`, and `src/app/*.rs`, and verify `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items` succeeds
- [x] 2.2 Keep UI documentation concise and avoid restating self-evident GTK builder calls; verify the docs describe GTK-specific invariants and accessibility behavior by reviewing generated documentation or source

## 3. Documentation workflow

- [x] 3.1 Update the `README.md` Development section with commands to build/open private-item documentation and run the warning-free rustdoc check, and verify each documented command runs as written
- [x] 3.2 Update `AGENTS.md` verification instructions and conventions to require the warning-free rustdoc check and document the rustdoc comment policy, and verify the documented verification suite matches the commands actually used
- [x] 3.3 Verify documentation coverage enforcement catches an undocumented public item by temporarily adding one, confirm strict Clippy reports it, then remove the probe and confirm strict checks pass again

## 4. Integration checks and refactoring

- [x] 4.1 Run the complete strict verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and confirm documentation HTML is generated and doctests pass
- [x] 4.2 Refactor the documentation, lint configuration, and example snippets changed by this change to simplify wording, remove duplication, and keep doc examples concise without altering specified behavior, then re-run all strict checks from `AGENTS.md` including the warning-free rustdoc build

## Workflow follow-up

- Archive the change after review and verification are complete.
