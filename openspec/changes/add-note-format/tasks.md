# Tasks

Prerequisite: apply `build-notebook-shell` first.

## 1. Note format and strict Markdown parser

- [ ] 1.1 Add loosely versioned dependencies for CommonMark parsing, YAML front matter, timestamps, and errors to `Cargo.toml`, and expose new `note` and `markdown` modules from `src/lib.rs`; verify `cargo check` succeeds with the new dependencies.
- [ ] 1.2 Implement `src/note.rs` with front matter parsing/serialization, managed `title`/`created`/`updated` fields, unknown-field preservation, plain Markdown fallback, malformed-YAML errors, and atomic note save; verify unit tests cover every scenario in `specs/markdown-notes/spec.md` and pass with `cargo test`.
- [ ] 1.3 Implement `src/markdown.rs` converting strict CommonMark events into a UI-independent document model retaining standard structures and link destinations without CamelCase or bare-URL detection; verify unit tests cover headings, lists, emphasis, code blocks, blockquotes, standard links, and plain CamelCase/bare-URL text, and pass with `cargo test`.
- [ ] 1.4 Document the note file format, YAML metadata rules, plain-file fallback, and strict Markdown support in `README.md`; verify the documented examples match the unit-tested codec and parser.

## 2. Verification

- [ ] 2.1 Run `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict`, and fix any failures so all commands exit with status code 0.
- [ ] 2.2 Verify a temporary notebook note round-trips through the codec with unknown custom fields preserved and that `GSK_RENDERER=cairo cargo run` still launches the notebook shell with the new library modules linked.

## 3. Refactoring

- [ ] 3.1 Refactor the note codec and Markdown parser to remove duplication, clarify error types, and simplify front matter boundary handling without altering specified behavior; verify by re-running `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict` with all commands exiting 0.
