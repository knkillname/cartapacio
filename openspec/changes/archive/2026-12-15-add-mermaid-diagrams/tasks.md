# Tasks

## 1. Mermaid capability and recognition

- [x] 1.1 Add `src/capabilities/mermaid.rs` with the `mermaid` descriptor (`Mermaid Diagrams` label, description, default disabled) and register it in the capability registry; implement fenced-block recognition that trims surrounding whitespace and matches `mermaid` case-insensitively while leaving other languages untouched; add unit tests for lowercase, mixed-case, whitespace, other languages, language-less fences, and disabled capability; verify with `cargo test`
- [x] 1.2 Extend the preview block contribution so enabled recognized Mermaid blocks become declarative embedded SVG elements carrying accessible source text and fallback, while disabled blocks and Edit view remain ordinary code blocks; add unit tests for emitted elements, disabled code-block rendering, normal code languages, and malformed-input fallback emission; verify with `cargo test`

## 2. Pure-Rust renderer, cache, and Read view

- [x] 2.1 Add a loose dependency on a pure-Rust Mermaid-to-SVG crate with CLI/PNG default features disabled and implement an isolated `MermaidRenderer` adapter with source-size limits, typed parse/unsupported/render errors, and theme palette adaptation for foreground, background, and contrast; add unit tests for a supported flowchart and sequence diagram producing SVG, invalid syntax returning an error, unsupported syntax returning an error, and oversize input being rejected; verify with `cargo test` and `cargo build`
- [x] 2.2 Add a bounded Mermaid cache keyed by source, theme palette, and scale that stores SVG results and errors, and add unit tests for unchanged-key reuse, edited-source invalidation, theme/scale key separation, and error reuse; verify with `cargo test`
- [x] 2.3 Wire the Mermaid adapter to the shared SVG preview element rasterizer and GTK child-anchor rendering, placing diagrams as block elements within readable width with theme colors, scale-aware rasterization, accessible diagram label/description, non-focusable behavior, and re-render on content, capability, theme, or scale changes; verify manually in Read view with light, dark, high-contrast, large-text, HiDPI, wide diagram, links and selection around diagrams, disabled capability, Edit view, and malformed fallback cases, and confirm no files are created in the notebook
- [x] 2.4 Document the `Mermaid Diagrams` preference, fenced `mermaid` syntax, pure-Rust offline rendering, supported-scope limits, and fallback behavior in `README.md`; verify every documented example and behavior matches the implementation

## 3. Integration checks and refactoring

- [x] 3.1 Run the complete strict verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and manually check diagram caching, keyboard scrolling past diagrams, selection/link behavior around diagrams, note files remaining unchanged, and rest of page rendering when a diagram fails
- [x] 3.2 Refactor Mermaid block recognition, renderer adapter, cache keys, and shared SVG element integration to remove duplication and keep crate-specific details isolated without altering specified behavior, then re-run all strict checks in `AGENTS.md` including the warning-free rustdoc build and `openspec validate --all --strict`

## Workflow follow-up

- Archive the change after review and verification are complete.
- Verify the archived `mermaid-diagrams` spec is present under `openspec/specs/` and the shared SVG rendering path is documented for future preview-element capabilities.
