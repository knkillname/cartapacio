# Tasks

## 1. Expansion Model and Filtered Flattening

- [x] 1.1 Add a UI-independent `SidebarExpansion` model with default-expanded state, collapse/expand toggling by page base path, ancestor reveal for active-page navigation, and retention/pruning for existing pages; verify unit tests cover default-expanded behavior, toggling, ancestor reveal, stale-path pruning, and no persistence or notebook file changes.
- [x] 1.2 Extend `SidebarRow` with parent/expanded metadata and update sidebar flattening to skip descendants of collapsed pages while preserving row order, depth, page labels, and `SidebarEntry` row-index mapping; verify sidebar tests cover parent versus leaf rows, collapsed and expanded branch rows, nested branches, empty notebooks, and row-to-page base/content paths.

## 2. Sidebar Controls and Shell Integration

- [x] 2.1 Render an accessible flat disclosure control only on rows with subpages, using directional expand/collapse icons, accessible names that include the page title and state, protected row activation so toggling does not open or switch pages, and focus restoration after refresh while leaving leaf rows free of disclosure controls; verify accessible-name helpers and row metadata with unit tests and verify the application builds with `cargo build`.
- [x] 2.2 Store session expansion state in `ShellState`, reset it when switching or closing notebooks, prune stale paths on refresh, reveal collapsed ancestors when opening a descendant page, and preserve collapsed branches across non-navigation sidebar refreshes without modifying notebook files; verify helper and shell-state tests cover reset, retention, ancestor reveal, and existing page selection, context-menu, and refresh flows.

## 3. Documentation

- [x] 3.1 Update `docs/user-guide/notebooks.md` and `docs/development/manual-ui-verification.md` with collapsible page branches, leaf-row behavior, default-expanded state, active-page reveal, refresh retention, and pointer/keyboard/accessibility verification steps; refresh front-matter `updated` timestamps and relative links, then verify `cargo test --test docs_cartapacio` and `openspec validate --all --strict` pass.

## 4. Refactoring and Strict Verification

- [x] 4.1 Refactor the sidebar expansion model, filtered flattening, disclosure controls, and shell refresh integration to simplify state transitions and callback wiring without altering specified behavior, then verify the full strict checks: `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`.
