# Tasks

## 1. Math capability and parsing

- [x] 1.1 Add `src/capabilities/math.rs` with the `math` descriptor (`LaTeX Math` label, description, default disabled) and register it in the capability registry; contribute `pulldown_cmark::Options::ENABLE_MATH` only when the capability is requested and available, and add unit tests for registry metadata, enabled/disabled parser options, and unavailable behavior; verify with `cargo test`
- [x] 1.2 Extend the document model and parser contribution path with inline and display math nodes that retain exact TeX source for `$...$` and `$$...$$` when `math` is enabled, while keeping disabled syntax literal and code spans/blocks and escaped dollars unaffected; add unit tests covering inline, display, code, escaped dollar, malformed/unclosed delimiters, and disabled parsing, and verify with `cargo test`
- [x] 1.3 Add capability integration tests confirming math nodes are only produced through the feature-aware parser, strict baseline callers such as links and tasks are unchanged, and note bodies are never modified during parsing; verify with `cargo test`

## 2. Typesetting, preview elements, and cache

- [x] 2.1 Add loose dependencies on the pure-Rust RaTeX layout/SVG crate family and SVG rasterization crate, then implement an isolated `MathRenderer` adapter that typesets TeX to SVG with intrinsic dimensions, theme foreground color handling, input limits, and typed parse/layout errors; add unit tests for a representative formula SVG result and malformed/unsupported formula errors, and verify with `cargo test` and `cargo build`
- [x] 2.2 Add the shared pure-Rust SVG rasterization helper that converts SVG plus scale into RGBA pixels and logical dimensions, and extend preview elements to carry SVG content with intrinsic dimensions, accessible TeX text, and fallback source; add unit tests for raster dimensions, decoding failure fallback, and preview element ordering; verify with `cargo test`
- [x] 2.3 Update feature-aware preview rendering to emit inline and display math preview elements with centered display placement metadata and to emit literal TeX plus a concise non-fatal notice when typesetting or rasterization fails; add unit tests for valid inline/display emission, malformed fallback, surrounding content preservation, and disabled literal rendering; verify with `cargo test`
- [x] 2.4 Implement a bounded formula cache keyed by TeX source, display mode, foreground color, and scale for SVG/raster results and errors, add unit tests for repeated-key reuse, edited-source invalidation, theme/scale key separation, and bounded retention, and verify with `cargo test`
- [x] 2.5 Render math preview elements in `src/app/preview_view.rs` using `GtkTextView` child anchors and `GtkPicture` textures with inline baseline-friendly sizing, centered display blocks that scale or scroll within readable width, theme foreground from the GTK style context, device scale, accessible TeX labels/descriptions, and re-render on theme, scale, capability, or content changes; verify manually with light, dark, high-contrast, large-text, HiDPI, wide display, inline-beside-link, keyboard scrolling, selection, and malformed-formula fallback cases

## 3. Integration and documentation

- [x] 3.1 Document the `LaTeX Math` preference, inline/display syntax, pure-Rust offline rendering, supported-scope limits, and malformed fallback in `README.md`, and verify the documented examples match implemented behavior
- [x] 3.2 Run the complete strict verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and manually confirm formulas never modify note files, caching avoids repeated typesetting, surrounding links remain operable, and fallback keeps the rest of the page rendered
- [x] 3.3 Refactor the math parser contribution, renderer adapter, SVG rasterizer, cache, and GTK child-widget rendering to reduce duplication and keep crate-specific APIs isolated behind the adapter without changing specified behavior, then re-run all strict checks in `AGENTS.md` including the warning-free rustdoc build and `openspec validate --all --strict`

## Workflow follow-up

- Archive the change after review and verification are complete.
- Verify the archived `latex-math` spec is present under `openspec/specs/` and Mermaid diagrams can reuse the shared SVG preview element pipeline.
