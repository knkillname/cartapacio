# Design

## Context

See `proposal.md` for motivation and `specs/latex-math/spec.md` for requirements. This change builds on `add-markdown-capability-framework`: the registry supplies the `math` descriptor and `FeatureSet`, `src/markdown.rs` parses notes into a UI-independent `Document`, `src/preview.rs` produces a feature-aware preview model with declarative embedded elements, and `src/app/preview_view.rs` maps preview content onto a `GtkTextView`. `pulldown-cmark` 0.13 exposes `Options::ENABLE_MATH` and `Event::InlineMath`/`DisplayMath`; GTK/Pango cannot typeset TeX directly. The project dynamically links only system GTK/libadwaita, forbids unsafe code, enforces strict Clippy and rustdoc checks, and currently has no WebKitGTK, Node.js, KaTeX, or TeX binaries installed. Formula rendering must therefore be pure Rust, offline, and isolated behind an adapter.

## Goals / Non-Goals

**Goals:**

- Parse inline and display math only when the `math` capability is enabled, preserving raw TeX source and strict behavior when disabled or inside code.
- Typeset formulas with a pure-Rust pipeline to SVG, rasterize SVGs for GTK at the active color and scale, and display inline and centered block layouts within the existing readable-width Read view.
- Keep formula rendering cached, accessible, and safely fallible without modifying note files.
- Establish the shared embedded SVG preview element and rasterization path that Mermaid diagrams will reuse.

**Non-Goals:**

- Full LaTeX document compilation, bibliography, packages, page layout, or arbitrary macros outside the math typesetting subset supported by the renderer.
- Equation numbering, cross-references, MathML/HTML export, editing toolbars, or live split preview.
- Changing the on-disk Markdown format, adding front matter fields, or introducing WebKit/Node/external LaTeX processes.
- Supporting raw HTML math or non-standard delimiters beyond the parser's math syntax.

## Decisions

### Parser contribution and document nodes

The `math` capability descriptor contributes `pulldown_cmark::Options::ENABLE_MATH` to the framework's parser options only when requested and available. `src/markdown.rs` handles the resulting events by producing UI-independent inline and display math nodes (or typed extension nodes supplied through the framework's capability model) that retain the exact TeX source. Code spans and fenced or indented code blocks are already distinct parser states and remain untouched; escaped dollars are handled by `pulldown-cmark`'s math delimiter rules. When `math` is disabled, the parser receives no math option and the existing strict plain-text/paragraph behavior remains.

The renderer never rewrites Markdown source. Math nodes carry source strings used for rendering, cache keys, accessible labels, and fallback output.

### Pure-Rust typesetting and rasterization

Isolate typesetting behind a small internal adapter (for example `MathRenderer`) with `render(tex, display, color) -> Result<MathSvg, MathError>`. The initial implementation uses the RaTeX crate family (`ratex-parser`, `ratex-layout`, `ratex-svg`, with embedded KaTeX fonts where needed) to parse TeX, lay it out, and emit SVG with intrinsic dimensions; version requirements stay loose per project conventions. The adapter owns error mapping, color injection/theme handling, and any upstream API isolation so the crate can be replaced without changing the parser, document model, or GTK code.

SVG rasterization lives in a shared pure-Rust helper (using `resvg`/`usvg`) that produces an RGBA raster plus logical dimensions. The shared helper is reusable by Mermaid diagrams later. `src/app/preview_view.rs` converts the raster into a `gdk::MemoryTexture`/paintable for a `GtkPicture` widget; it does not type or rasterize formulas itself.

Alternative considered: embedding WebKitGTK with KaTeX/MathJax or a Node helper. Rejected because it adds large system/runtime dependencies, a web rendering stack, script lifecycle, and accessibility/theming complexity for formulas. Alternative considered: shelling out to system LaTeX or MathJax CLI. Rejected because the capability would be unavailable on stock Ubuntu without extra packages and would introduce process/security/temp-file concerns.

### Read view embedding and layout

Extend the shared embedded preview element representation with an SVG element carrying accessible text and fallback source. `render_document_with` emits inline math elements within text flow and display math as block elements with their own line placement. The GTK Read view uses `GtkTextView` child anchors (`add_child_at_anchor`) for embedded widgets because the existing Read view is a single selectable text buffer; this preserves surrounding text selection, links, scrolling, and existing link hit-testing. Inline formulas use a compact `GtkPicture` with baseline-friendly margins; display formulas use a centered child widget inside the readable-width container with a `GtkScrolledWindow` or shrinkable `GtkPicture` so oversized formulas scale or scroll without clipping or widening the window. Replacement renders clear old child anchors/widgets with the buffer reset.

An alternative was switching the entire Read view to a block widget list or WebView. A widget list would require reimplementing text selection, links, keyboard text navigation, and accessibility; WebView adds a system dependency and diverges from native GTK theming. Child anchors keep the change incremental and let Mermaid reuse the same block element path.

### Theme, scale, cache, and accessibility

Before rendering, the app reads the effective foreground color from the GTK style context and the device scale factor, and passes them to the renderer. The SVG adapter applies the color (or normalizes SVG color attributes through the adapter if the upstream layout engine does not accept a color directly) and rasterizes at device scale with a slight supersampling factor for crisp HiDPI output. Theme/scale changes trigger a re-render of the active Read view. Low-contrast or high-contrast system styles still supply a contrasting foreground from GTK styling rather than hard-coded black/white. Formula widgets expose `GtkAccessible` labels/descriptions containing the original TeX source and use an image-like role without becoming focus traps.

Caching uses a key of `(tex_source, display_mode, foreground_color, scale)` and stores either the rendered SVG/raster result. Cache entries are bounded (for example clear or evict when over a modest limit) and reused across Read view re-renders when keys match; editing a formula changes the key. Rasterization errors and typesetting errors are cached as errors to avoid repeated work on the same malformed formula.

### Fallback behavior

`MathRenderer` returns typed errors for parse/layout/svg failures and input/resource limits; the preview model converts failures into fallback content containing the original TeX source and a concise inline notice (for example `Formula could not be rendered`). The fallback is rendered as ordinary selectable text next to the surrounding content; a failure never aborts rendering the rest of the document, never writes files, and never panics. Read view loading remains non-blocking and the source remains untouched in Edit view.

### SOLID/DRY/KISS architecture diagrams

#### SOLID: typesetting adapter separated from preview placement

```mermaid
classDiagram
    class Capability {
        <<interface>>
        +descriptor() CapabilityDescriptor
        +parserOptions() Options
        +previewElements(document) PreviewElement
    }

    class MathCapability {
        +descriptor() CapabilityDescriptor
        +parserOptions() Options
        +previewElements(document) PreviewElement
    }

    class MathRenderer {
        <<interface>>
        +render(tex, display, color) MathResult
    }

    class RatexMathRenderer {
        +render(tex, display, color) MathResult
    }

    class MathSvg {
        +svg: String
        +width: f64
        +height: f64
    }

    class MathError
    class DocumentMathNode {
        +tex: String
        +display: bool
    }
    class SvgPreviewElement
    class PreviewRenderer
    class EmbeddedPreviewWidget

    Capability <|.. MathCapability
    MathCapability --> MathRenderer
    MathRenderer <|.. RatexMathRenderer
    RatexMathRenderer ..> MathSvg : produces
    RatexMathRenderer ..> MathError : returns
    MathCapability ..> DocumentMathNode : contributes
    MathCapability ..> SvgPreviewElement : contributes
    PreviewRenderer ..> DocumentMathNode : renders
    PreviewRenderer ..> SvgPreviewElement : renders
    PreviewRenderer --> EmbeddedPreviewWidget : creates
```

The math capability owns TeX parsing options, typesetting, theme color handling, cache keys, and errors. Preview and GTK code render declarative SVG elements generically, so changing the typesetting crate does not affect layout or navigation.

#### DRY: shared SVG pipeline for math and diagrams

```mermaid
classDiagram
    class MathCapability
    class MermaidCapability
    class SvgPreviewElement {
        +svg: String
        +accessibleSource: String
        +fallbackText: String
        +display: bool
    }
    class SvgRasterizer {
        +rasterize(svg, color, scale) RasterImage
    }
    class RasterImage {
        +width: int
        +height: int
        +pixels: bytes
    }
    class GdkTextureFactory {
        +fromRaster(image) GdkTexture
    }
    class EmbeddedPreviewWidget {
        +showFallback(text)
    }

    MathCapability ..> SvgPreviewElement : contributes
    MermaidCapability ..> SvgPreviewElement : contributes
    SvgPreviewElement --> SvgRasterizer
    SvgRasterizer ..> RasterImage : produces
    RasterImage --> GdkTextureFactory
    GdkTextureFactory --> EmbeddedPreviewWidget
    SvgPreviewElement --> EmbeddedPreviewWidget : fallback and accessibility
```

Inline/display math and future diagrams share the declarative SVG element type, rasterization helper, texture creation, fallback presentation, and accessibility pattern. Only TeX typesetting and source extraction are math-specific.

#### KISS: in-process conversion with local cache

```mermaid
sequenceDiagram
    participant Preview as Preview Renderer
    participant Math as Math Capability
    participant Cache as Formula Cache
    participant Adapter as MathRenderer
    participant View as Read View

    Preview->>Math: render(tex, display, color, scale)
    Math->>Cache: lookup(key)
    alt Cache hit
        Cache-->>Math: cached result
    else Cache miss
        Math->>Adapter: render(tex, display, color)
        alt Typesetting succeeds
            Adapter-->>Math: MathSvg
            Math->>Cache: store SVG result
        else Typesetting fails
            Adapter-->>Math: MathError
            Math->>Cache: store fallback result
        end
    end
    alt Rendered result available
        Math-->>Preview: SvgPreviewElement
        Preview->>View: Add GtkPicture at text child anchor
    else Fallback result
        Math-->>Preview: FallbackText with notice
        Preview->>View: Render selectable TeX text
    end
```

There is no browser, external process, temporary file, or network access. The capability converts source to SVG in-process, uses a small keyed cache, and falls back to plain text on failure.

## Risks / Trade-offs

- [Pure-Rust typesetting crates are early-stage or cover a subset of LaTeX] → Isolate behind `MathRenderer`, pin loose versions, test representative formulas, and fall back to readable TeX source with a notice for unsupported input.
- [Typesetting on the GTK main thread can cause visible delay for large formulas] → Keep a cache, enforce a conservative input-size limit with fallback notice, and keep individual formula rendering bounded; move to background rendering later only if measurements justify it.
- [SVG color injection may not match upstream options] → Normalize palette/color attributes inside the adapter and verify light, dark, and high-contrast screenshots; treat missing color support as a render-error fallback rather than unreadable output.
- [Child-anchor widgets can disrupt text selection, accessibility, or focus order] → Keep widgets non-focusable, expose accessible TeX labels, preserve surrounding text runs, and test keyboard scrolling, link activation, and selection manually.
- [HiDPI rasterization increases memory and blurriness if scale changes] → Cache by scale, rasterize at device scale with supersampling, and invalidate on scale/theme notifications.
- [Adding resvg/ratex crates increases build time and binary size] → Use default-features-disabled pure-Rust crates where possible and keep the adapters narrow; no system libraries are introduced.

## Migration Plan

No runtime or note-format migration. The capability is disabled by default, so existing notes and Read views are unchanged until users enable `LaTeX Math` in Preferences. Rollback removes the capability, its dependencies, and the embedded element support when unused; notes containing TeX remain plain Markdown and no files were transformed.

## Open Questions

None blocking. Exact supported TeX command coverage follows the chosen renderer and can expand without changing the specs or public contracts.
