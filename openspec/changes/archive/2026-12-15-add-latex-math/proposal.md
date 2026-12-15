# Proposal

## Why

Technical notes frequently need inline and displayed mathematical formulas. Strict CommonMark currently leaves `$...$` and `$$...$$` as literal text, so Cartapacio cannot present equations without leaving the reader to mentally parse TeX. The capability framework makes LaTeX support an opt-in Read-view capability that preserves raw TeX in `.md` files and avoids a browser engine or external TeX installation.

## What Changes

- Add the `math` capability, disabled by default, with a generated Preferences row labeled `LaTeX Math` and a description explaining inline and display formula rendering.
- When `math` is enabled, enable `pulldown-cmark` math parsing and represent inline `$...$` and display `$$...$$` formulas as UI-independent document nodes that retain the original TeX source; when disabled, the same text remains literal CommonMark text.
- Render formulas in Read view as embedded scalable formula elements produced by a pure-Rust LaTeX typesetting pipeline to SVG and rasterized for GTK, with proper inline and centered display layouts, HiDPI scaling, responsive width handling, and theme foreground colors for light, dark, and high-contrast modes.
- Cache rendered formulas by TeX source, color, and scale so repeated Read view renders do not re-typeset unchanged formulas.
- Preserve accessible reading: each formula exposes the original TeX as its accessible label, surrounding text remains selectable and scrollable, and formulas fit the readable content width without clipping.
- Fall back safely on malformed or unsupported TeX by displaying the literal source text and a brief non-fatal inline notice without writing to the note or blocking the Read view.
- Add shared preview extension-element support for embedded scalable content, which later diagram capabilities can reuse.
- Cover parsing, rendering, fallback, theming, and disabled behavior with unit tests and document the capability in `README.md`.

## Capabilities

### New Capabilities

- `latex-math`: Toggleable inline and display LaTeX math parsing and Read-view rendering, theming, accessibility, caching, and malformed-formula fallback behavior.

### Modified Capabilities

None. The capability framework change establishes the strict baseline and capability extension rules, and the new capability owns all math-specific behavior.

## Impact

- Adds UI-independent math parsing/rendering modules under `src/capabilities/math.rs` (and a focused typesetting adapter) with unit tests and rustdoc examples.
- Extends `src/markdown.rs` document nodes for math formulas gated by the `math` capability, and extends `src/preview.rs` plus `src/app/preview_view.rs` to render embedded formula elements.
- Adds loose dependencies on a pure-Rust LaTeX layout/SVG pipeline and SVG rasterization, with no Node, WebKitGTK, external TeX binaries, network access, or new system libraries; the renderer stays isolated behind an internal adapter so it can be replaced.
- Defaults leave existing notes and Read view rendering unchanged; no note format, front matter, or on-disk migration changes.

## Design Principles

### SOLID: math owns typesetting while the pipeline owns placement

```mermaid
flowchart TD
    Capability[capabilities::math] --> Parser[Enable math parser option]
    Capability --> Renderer[TeX to SVG renderer adapter]
    Renderer --> Element[PreviewExtension::Svg with TeX alt]
    Parser --> Nodes[Document math nodes]
    Nodes --> Preview[Preview renderer]
    Element --> Preview
    Preview --> Gtk[Generic embedded element widget]
    Gtk --> Cache[Formula render cache]
```

The math module owns TeX validation, typesetting, SVG production, and cache keys. The Markdown and preview modules only know UI-independent math nodes and declarative embedded SVG elements, so another renderer can replace the adapter without touching GTK or parsing code.

### DRY: one formula representation serves parsing, rendering, and accessibility

```mermaid
flowchart LR
    Source[Raw TeX in note] --> Node[Math node with source]
    Node --> Preview[Preview formula element]
    Preview --> Render[Render SVG]
    Preview --> Alt[Accessible TeX label]
    Preview --> Fallback[Literal TeX fallback]
    Render --> Raster[Rasterize and cache]
    Raster --> View[Read view]
    Fallback --> View
```

The raw TeX string is the single source of truth for typesetting, accessible labels, cache keys, and error fallback. Display and inline layout differ only in the element presentation and parser node kind.

### KISS: pure-Rust local pipeline

```mermaid
flowchart TB
    TeX[TeX source] --> Layout[Pure-Rust layout engine]
    Layout --> Svg[SVG output]
    Svg --> Raster[Pure-Rust rasterizer]
    Raster --> Texture[GTK texture]
    Texture --> View[Read view]
```

Using library crates that parse, lay out, emit SVG, and rasterize in-process keeps rendering offline and deterministic, avoids embedding a browser or spawning external commands, and fits the project's dynamic-linking constraints.
