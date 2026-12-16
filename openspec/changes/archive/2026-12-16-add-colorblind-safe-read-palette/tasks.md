# Tasks

## 1. Colorblind-Safe Theme Tokens

- [x] 1.1 Extend `src/theme/typography.rs` with blue-tinted heading ink roles, semantic syntax roles, and HIG-aligned non-italic emphasis, and verify unit tests cover heading hierarchy, emphasis behavior, and syntax-role identifiers.
- [x] 1.2 Extend `src/theme/palette.rs` with `SyntaxPalette`, heading, task-marker, and colorblind-safe syntax colors derived through contrast enforcement and high-contrast flattening, and verify unit tests cover light/dark contrast, distinct role colors, blue-tinted headings, and flattened high-contrast roles.
- [x] 1.3 Document the expanded palette and role APIs with rustdoc examples and verify `cargo test --doc` and warning-free `cargo doc` checks pass.

## 2. Syntax Tokenizer and Preview Rendering

- [x] 2.1 Add the UI-independent `src/document/syntax.rs` tokenizer for common fenced languages with alias resolution and exact byte-span output, and verify unit tests cover keywords, types, functions, strings, numbers, comments, multiline literals, aliases, unknown languages, Unicode, and unclosed constructs.
- [x] 2.2 Render syntax spans as semantic `PreviewTag::Syntax` runs on the shared code-block surface and render task markers with distinct `☒`/`☑` `PreviewTag::TaskMarker` runs, and verify preview tests cover exact code text, token tags, offsets, plain fallback, and task marker shapes.
- [x] 2.3 Map the new heading, syntax, task-marker, and non-italic emphasis roles in the GTK style adapter and tag naming, and verify app unit tests cover semantic role mapping and `cargo build` succeeds.

## 3. Documentation and Refactoring

- [x] 3.1 Update `docs/user-guide/reading-and-editing.md`, `docs/user-guide/tasks.md`, and `docs/development/manual-ui-verification.md` with the colorblind-safe palette, blue headings, syntax highlighting, task marker shapes/colors, non-italic emphasis, and light/dark/high-contrast verification steps; refresh front-matter `updated` timestamps and verify `cargo test --test docs_cartapacio` and `openspec validate --all --strict` pass.
- [x] 3.2 Refactor the changed palette, tokenizer, preview, and GTK style code to simplify span iteration, color derivation, and role mapping without altering specified behavior, then verify with the full strict checks: `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`.
