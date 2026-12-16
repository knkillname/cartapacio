# Tasks

## 1. Typography Token Model

- [x] 1.1 Add the UI-independent `src/typography.rs` module with semantic Read-view roles, relative heading scales, weights, measure, leading, and spacing tokens, and verify unit tests cover four distinct heading size steps, H4–H6 weight/color differentiation, monotonic heading and block spacing, and large-text-relative scaling.
- [x] 1.2 Add pure palette derivation and contrast helpers in `src/typography.rs` for primary/secondary ink, link accent, code surface, and rules, including high-contrast flattening, and verify unit tests cover light/dark role derivation, contrast fallback thresholds, and non-color cues.
- [x] 1.3 Document the token model and palette helpers with rustdoc examples and verify `cargo test --doc` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items` pass.

## 2. GTK Theme Resolution and Read View Styling

- [x] 2.1 Add the GTK-facing `src/app/typography.rs` adapter that resolves active libadwaita theme colors, system UI font family, effective body font size, true italic availability, and semibold availability with tested fallbacks, and verify `cargo test` covers the pure fallback decisions and `cargo build` succeeds.
- [x] 2.2 Apply a Read-view CSS class and provider for relative line height and rule styling, add a dedicated Read-view clamp and margins targeting a 45–75 character measure while keeping the Edit-view width wider, and verify widget-construction/helper tests plus `cargo test` pass.
- [x] 2.3 Configure Read-view tags for headings, body, emphasis, strong, links, and code from the resolved tokens, reapply tokens to existing buffer tags on every render, and refresh on system font/text-size changes as well as dark, contrast, and scale changes, and verify targeted tests plus `cargo test` pass.

## 3. Semantic Block Treatments

- [x] 3.1 Render `PreviewTag::ThematicBreak` runs as non-focusable horizontal rule widgets through text child anchors without changing preview model text, and verify tests cover heading offsets after rules, fallback text, and selectable surrounding content.
- [x] 3.2 Style code spans/blocks, block quotes, nested lists, links, and headings with the semantic tokens, preserving link underlines and high-contrast structural cues, and verify tests cover tag role mapping and offset-sensitive rendering with `cargo test`.

## 4. Shared Math and Mermaid Typography

- [x] 4.1 Extend `PreviewContext` with the effective body font size and resolved system UI font family, update its defaults and constructors at the GTK Read-view boundary, and verify `cargo test` passes for preview context defaults and capability call sites.
- [x] 4.2 Update the LaTeX math capability and renderer to use the context body font size instead of the fixed 24-pixel base, include the effective typography size in the cache key, and verify unit tests cover inline/display sizing changes and cache invalidation when font size changes.
- [x] 4.3 Update the Mermaid capability and renderer to use the context font family and shared theme palette, include the font family in the cache key, and verify unit tests cover font-family propagation, high-contrast palette adaptation, and cache invalidation when the family changes.

## 5. Integration Verification, Documentation, and Refactoring

- [x] 5.1 Run the application on the host and manually verify Read-view typography in light, dark, high-contrast, large-text, wide, and narrow-window states across headings, body text, emphasis, code, quotes, nested lists, links, thematic breaks, inline/display math, and Mermaid diagrams, using `GSK_RENDERER=cairo` when needed, and record the verification results.
- [x] 5.2 Update `docs/user-guide/reading-and-editing.md` with the Read-view typographic behavior and `docs/development/manual-ui-verification.md` with the typography visual checklist, refresh front-matter `updated` timestamps and relative links, and verify `cargo test --test docs_cartapacio` and `openspec validate --all --strict` pass.
- [x] 5.3 Refactor the code changed by this change to simplify token resolution, tag application, palette helpers, and capability context plumbing without altering specified behavior, then verify with the full strict checks: `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`.
