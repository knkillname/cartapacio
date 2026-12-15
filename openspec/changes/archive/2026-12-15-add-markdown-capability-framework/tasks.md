# Tasks

## 1. Capability core and registry

- [x] 1.1 Add `src/capabilities/mod.rs` with `CapabilityDescriptor`, the static ordered registry, registry validation, availability, `FeatureSet` resolution, and declarative contribution types for parser/model additions, preview elements, and Read-view page extras; document the module with rustdoc and verify unit tests for duplicate/invalid IDs, descriptor defaults, unknown IDs, and requested-vs-active availability pass with `cargo test`
- [x] 1.2 Add `src/preferences.rs` with `$XDG_CONFIG_HOME`/`$HOME/.config` path resolution, versioned `key=value` serialization and parsing, unknown-ID ignoring, malformed/unsupported-version default fallback, and atomic temporary-file save; add unit tests covering explicit environment paths, round-trip, malformed input, unknown IDs, and atomic writes, and verify with `cargo test`
- [x] 1.3 Extend `src/markdown.rs` and `src/preview.rs` with feature-aware entry points while keeping `markdown_options`, `parse_markdown`, and `render_document` as strict-baseline wrappers for links and tasks; add ordered preview extension elements with fallback content and heading metadata with plain-text labels, levels, ordinals, and Unicode character offsets; verify unit tests for unchanged strict behavior, multibyte heading offsets, duplicate headings, and disabled fallback pass with `cargo test`
- [x] 1.4 Add generic page-extra data types and provider helpers for collapsible sections and heading-anchor/page entries, implement the `toc` capability module and descriptor (`toc`, `Table of Contents`, default disabled), and add unit tests for heading extraction order, empty-heading skipping, level indentation, ordinal anchors, disabled contributions, and registry registration; verify with `cargo test`

## 2. Preferences and Read view UI

- [x] 2.1 Add the `Preferences` item to the Main Menu in `src/app.rs` and implement a modal capability preferences dialog generated from registry descriptors with an accessible switch row per capability, availability reasons for insensitive rows, initial focus, and Esc dismissal; verify manually with `GSK_RENDERER=cairo cargo run` and a temporary notebook that menu placement, labels, accessibility, keyboard navigation, and Esc work
- [x] 2.2 Bind capability switch toggles to the preferences store and in-memory `FeatureSet`, saving atomically outside the notebook and immediately re-rendering the open page only when Read view is active while leaving Edit view raw; verify persistence across restart, immediate Read refresh, Edit-view deferral, and that no file appears in the notebook with unit and manual checks
- [x] 2.3 Render page extras in Read view through a generic collapsible panel above the page body inside the readable-width clamp, using the `toc` contribution to list headings with level indentation and activating entries to scroll, place the cursor, and focus the matching heading; hide extras when disabled, empty, or in Edit view; verify manually with a long temporary page, duplicate headings, keyboard-only navigation, large text, high contrast, and heading refresh after editing
- [x] 2.4 Extend `src/app/preview_view.rs` and `apply_preview` to render ordered preview extension items using their declared fallback content while preserving existing text tags and link hit-testing, and add preview unit tests for fallback item rendering and character offset accounting; verify with `cargo test` and manual link activation in a page containing an extension fallback
- [x] 2.5 Document capability enablement, generated Preferences, preference file location, TOC behavior, and the contributor workflow for adding a capability module and registry entry in `README.md`, and update `AGENTS.md` architecture notes if needed; verify every documented statement and command matches the implementation

## 3. Integration checks and refactoring

- [x] 3.1 Run the complete strict verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and perform manual HIG checks for Preferences, TOC navigation, duplicate headings, persistence outside notebooks, high contrast, large text, and default strict rendering with all capabilities disabled
- [x] 3.2 Refactor the capability registry, preferences persistence, preview extension model, page-extra rendering, and TOC implementation to remove duplication and simplify names and data flow without changing specified behavior, then re-run all strict checks in `AGENTS.md` including the warning-free rustdoc build and `openspec validate --all --strict`

## Workflow follow-up

- Archive the change after review and verification are complete.
- Verify the archived capability specs are present under `openspec/specs/` and future capability changes can register against the framework.
