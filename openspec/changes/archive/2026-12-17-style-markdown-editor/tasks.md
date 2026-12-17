# Tasks

## 1. UI-independent source presentation model

- [x] 1.1 Add the `src/document/source/` module (`mod.rs`, `tests.rs`) with `SourceDocument`, `SourceRun`, `SourceTag`, and `SourceLink` types, wire it into `src/document/mod.rs` with updated rustdoc, and verify the module compiles and its initial offset/run tests pass with `cargo test document::source`.
- [x] 1.2 Implement the CommonMark event-range walker that derives content and marker runs for headings, strong, emphasis, code spans/blocks, links/images, block quotes, lists, task markers, and thematic breaks; verify with unit tests covering visible markers, nested constructs, multibyte text, CRLF, and incomplete markup staying plain via `cargo test document::source`.
- [x] 1.3 Integrate code-block syntax highlighting by shifting existing `document::syntax::highlight` spans into source byte ranges, with plain monospace fallback for untagged, indented, and unsupported languages; verify token ranges and copyable source preservation with unit tests in `cargo test document::source`.
- [x] 1.4 Resolve links through the existing `LinkStateProvider` into `SourceLink` ranges, destinations, and available/broken states; add tests for valid and broken destinations and add rustdoc/doctest examples for the public source-model API, verified with `cargo test document::source` and `cargo test --doc`.

## 2. Shared theme resolution and editor style mapping

- [x] 2.1 Split `src/app/style.rs` into `src/app/style/` with shared GTK palette/font resolution separated from the existing Read-view style adapter, preserving Read-view behavior; verify existing style tests and `cargo clippy --all-targets --all-features -- -D warnings`.
- [x] 2.2 Add a monospace face probe for non-synthesized italic or designed oblique faces and a pure emphasis-style fallback helper using the existing medium-weight/secondary-ink policy; verify both true-face and fallback paths with unit tests in `cargo test app::style`.
- [x] 2.3 Add `src/app/editor/style.rs` with `EditorStyle` built from the shared `ReadPalette`, monospace family, scale, and high-contrast state; map all `SourceTag` roles to `GtkTextTag` properties (one stable mono size, subdued marker priority, headings by weight/color, true italic/fallback emphasis, code surfaces and syntax colors, link underline and broken-link cue, high-contrast non-color cues) and verify configuration tests with `cargo test app::editor::style`.

## 3. Editor adapter and link activation

- [x] 3.1 Add the `src/app/editor/` buffer adapter that converts source byte ranges to GTK character offsets linearly, manages fixed named tags, and applies/removes tags without replacing buffer text; verify UTF-8 offset and tag-range tests plus cursor/selection/scroll preservation with `cargo test app::editor`.
- [x] 3.2 Wire editor restyling to buffer changes with idle coalescing and schedule a restyle on note load and Edit-mode entry; verify tests or the GTK harness show one coalesced restyle, unchanged dirty tracking, and preserved editing state via `cargo test`.
- [x] 3.3 Refresh editor tags on color-theme, high-contrast, monospace-font, and scale changes using the shared style resolver while preserving cursor and scroll; verify with tests or manual UI checks recorded in `docs/development/manual-ui-verification.md` and `cargo test`.
- [x] 3.4 Add the editor link controller with capture-phase `Ctrl+Click` activation that reuses the Read-view link resolution/opening path, keeps normal clicks for editing, and treats broken links as non-navigating with the error-underline cue; verify modifier/hit decisions and existing link tests with `cargo test app::editor` and `cargo test app::read_view`.

## 4. Integration checks and documentation

- [x] 4.1 Add integration coverage for raw-buffer preservation, incomplete markup styling, code syntax highlighting, broken links, and style refresh behavior; verify with `cargo test` and run the full strict check suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`).
- [x] 4.2 Update the relevant documentation pages under `docs/` (`docs/user-guide/reading-and-editing.md` and `docs/development/manual-ui-verification.md`, plus any affected links) to describe Edit-view Markdown styling, `Ctrl+Click` links, and high-contrast behavior, refreshing `updated` timestamps and relative links; verify with `cargo test --test docs_cartapacio`.

## 5. Refactoring

- [x] 5.1 Refactor the editor styling and shared style code added by this change to simplify helpers, remove duplication, keep every Rust source file within 1000 lines, and update rustdoc links without altering specified behavior; verify by re-running the full strict checks (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`).

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
- Verify the archived specs and documentation links.
