# Design

## Context

See `proposal.md` for motivation and `specs/mermaid-diagrams/spec.md` for requirements. This change builds on `add-markdown-capability-framework` for registry, toggles, and declarative preview elements, and on `add-latex-math` for the shared embedded SVG element model, rasterizer, theme/scale inputs, and `GtkTextView` child-anchor rendering. `src/markdown.rs` already parses fenced blocks as `Block::CodeBlock { language: Option<String>, text: String }`, and `src/preview.rs` currently renders all code blocks as text. The project forbids unsafe code, enforces strict lints/rustdoc, avoids extra system libraries, and currently has no Node.js or Chromium installed; a pure-Rust Mermaid renderer is available and can emit SVG in-process.

## Goals / Non-Goals

**Goals:**

- Recognize fenced `mermaid` blocks only when the `mermaid` capability is enabled and available.
- Render supported diagrams to SVG with a pure-Rust adapter, rasterize through the shared SVG pipeline, and embed them in Read view within readable width.
- Handle theme/scale, caching, accessible labels, and malformed/unsupported fallback without external runtimes or note changes.
- Keep the renderer implementation isolated so it can be replaced as pure-Rust Mermaid crates evolve.

**Non-Goals:**

- Full Mermaid.js feature parity or browser-rendered diagrams.
- Rendering diagrams in Edit view, exporting images to disk, or generating PNG/SVG files beside notes.
- Live diagram editing, clickable diagram interactions, or custom CSS themes beyond theme-aware legibility.
- Supporting non-Mermaid fenced languages or arbitrary diagram tools.

## Decisions

### Block recognition as a preview contribution

The `mermaid` capability contributes a preview-block hook that inspects parsed `Block::CodeBlock` values. It normalizes the info string by trimming and comparing ASCII case-insensitively against `mermaid`; when enabled and available, a matching block is converted into an embedded SVG element using the block source, otherwise the original code block is rendered unchanged. The Markdown parser stays capability-agnostic and continues emitting normal code blocks, preserving source ranges and strict baseline behavior. Edit view never invokes the hook, so raw fenced source remains editable.

The recognition helper returns a typed source request (`MermaidSource { text }`) and a render result (`DiagramSvg` or `MermaidError`) so unknown languages and disabled states do not attempt rendering. Other blocks such as `javascript`, `text`, or language-less fences remain code blocks.

### Pure-Rust renderer adapter and themes

Introduce an internal `MermaidRenderer` adapter with `render(source, palette) -> Result<DiagramSvg, MermaidError>`. The initial implementation wraps a pure-Rust Mermaid-to-SVG library (for example `mermaid-rs-renderer` with CLI/PNG default features disabled, or an equivalent pure-Rust crate selected after checking diagram coverage during implementation); loose version requirements follow project policy. The adapter isolates crate API differences, error translation, source-size limits, and theme handling, and can be swapped without touching capability registration, preview rendering, or GTK.

Theme handling receives the same palette inputs as math: foreground, background, and optional accent derived from the active GTK/libadwaita style, plus high-contrast awareness. Where the renderer supports theme configuration it is passed directly; otherwise the adapter normalizes SVG `fill`, `stroke`, and text colors or injects CSS/style variables so labels, edges, and node backgrounds remain legible in light, dark, and high-contrast modes. Rendered SVGs include background or transparent output chosen to match the page background; no image files are written.

Alternative considered: embedding WebKitGTK with Mermaid.js or invoking `mmdc`/Node/Chromium. Rejected because it adds large system/runtime dependencies, network/offline packaging concerns, slow startup, and security surface. Alternative considered: keeping only text/ASCII Mermaid. Rejected because the requested capability is diagram rendering; the pure-Rust SVG path fits the existing native preview architecture.

### Shared embedded SVG presentation

The capability returns the shared declarative SVG preview element from the LaTeX change with an accessible name/description derived from the Mermaid source (for example `Mermaid diagram: flowchart`) and full source retained for fallback. The preview renderer marks the element as a block-level element and places it between surrounding blocks. The GTK layer renders it through the shared `GtkTextView` child-anchor path using `GtkPicture`/`GtkScrolledWindow` or shrink-to-fit sizing inside the readable-width container, with `GtkAccessible` image role and description, non-focusable widget behavior, and preserved scrolling/selection/link behavior around it. Diagrams wider than the content width scale down or scroll without clipping or widening the window.

### Cache and rendering lifecycle

Cache keys combine Mermaid source, effective theme palette, and scale, plus renderer version/identity when useful. The capability caches the SVG result (including typed errors) and the shared SVG pipeline caches rasterized textures; a bounded cache prevents unbounded memory growth. Read view re-render reuses entries for unchanged keys. Theme or scale changes re-render the active page and produce fresh entries. Rendering runs in-process during Read view rendering; pure-Rust rendering is fast for typical diagrams, and a conservative source-size/complexity limit with a fallback notice protects the UI from pathological input. No background daemon or watcher is introduced.

### Fallback and safety

Malformed syntax, unsupported diagram types, renderer errors, and input limits produce a fallback containing the original fenced code block (with `mermaid` language label) and a concise non-fatal inline notice such as `Diagram could not be rendered`. The rest of the Read view remains rendered, no panic escapes the adapter, note files remain untouched, and Edit view still shows the original source. Error results are cached by source/theme/scale so repeated renders do not repeat failing work.

### SOLID/DRY/KISS architecture diagrams

#### SOLID: Mermaid capability isolated from Markdown and GTK

```mermaid
classDiagram
    class Capability {
        <<interface>>
        +descriptor() CapabilityDescriptor
        +previewBlocks(document) PreviewElement
    }

    class MermaidCapability {
        +descriptor() CapabilityDescriptor
        +previewBlocks(document) PreviewElement
    }

    class MermaidRenderer {
        <<interface>>
        +render(source, palette) DiagramResult
    }

    class PureRustMermaidRenderer {
        +render(source, palette) DiagramResult
    }

    class MermaidBlockRecognition {
        +matches(language) bool
        +source(codeBlock) MermaidSource
    }

    class DiagramSvg {
        +svg: String
        +accessibleSource: String
    }
    class MermaidError
    class SvgPreviewElement
    class PreviewRenderer
    class EmbeddedPreviewWidget

    Capability <|.. MermaidCapability
    MermaidCapability --> MermaidBlockRecognition
    MermaidCapability --> MermaidRenderer
    MermaidRenderer <|.. PureRustMermaidRenderer
    PureRustMermaidRenderer ..> DiagramSvg : produces
    PureRustMermaidRenderer ..> MermaidError : returns
    MermaidCapability ..> SvgPreviewElement : contributes
    PreviewRenderer ..> SvgPreviewElement : renders
    PreviewRenderer --> EmbeddedPreviewWidget : creates
```

The Mermaid module owns fenced-block matching, renderer selection, theme palette adaptation, cache keys, and errors. The parser still emits ordinary code blocks, and the GTK layer knows only shared SVG elements.

#### DRY: reuse LaTeX embedded-element infrastructure

```mermaid
classDiagram
    class MathCapability
    class MermaidCapability
    class SvgPreviewElement {
        +svg: String
        +accessibleSource: String
        +fallbackText: String
    }
    class SvgRasterizer {
        +rasterize(svg, color, scale) RasterImage
    }
    class ThemeScaleProvider {
        +foregroundColor() Color
        +scaleFactor() f64
    }
    class AccessibleImageHelper {
        +configureImage(widget, label, description)
    }
    class EmbeddedPreviewWidget

    MathCapability ..> SvgPreviewElement : contributes
    MermaidCapability ..> SvgPreviewElement : contributes
    ThemeScaleProvider --> MathCapability
    ThemeScaleProvider --> MermaidCapability
    ThemeScaleProvider --> EmbeddedPreviewWidget
    SvgPreviewElement --> SvgRasterizer
    SvgRasterizer --> EmbeddedPreviewWidget
    AccessibleImageHelper --> EmbeddedPreviewWidget
```

The Mermaid capability reuses the SVG element model, rasterizer, theme/scale provider, accessible image wrapper, and GTK child-anchor rendering introduced by LaTeX support; only source extraction and SVG generation differ.

#### KISS: deterministic fenced-block transform

```mermaid
stateDiagram-v2
    [*] --> FenceParsed
    FenceParsed --> CapabilityChecked
    CapabilityChecked --> CodeBlock: disabled or non-mermaid language
    CapabilityChecked --> Rendering: enabled and language mermaid
    Rendering --> EmbeddedDiagram: render succeeds
    Rendering --> FallbackCodeBlock: render error or input limit
    CodeBlock --> [*]
    EmbeddedDiagram --> [*]
    FallbackCodeBlock --> [*]
```

The change is a pure transformation from fenced source to an SVG element or the original code block, with no external process, browser, temporary files, or network access.

## Risks / Trade-offs

- [Pure-Rust Mermaid renderers may not cover every Mermaid syntax or match mermaid-cli output] → Isolate behind `MermaidRenderer`, document supported sample diagrams, and fall back to the original code block with a notice for unsupported input.
- [Theme normalization of arbitrary SVG output can miss colors or produce unreadable dark-mode diagrams] → Pass theme options where supported, normalize common SVG color attributes in the adapter, and manually verify light, dark, and high-contrast rendering.
- [Large diagrams can increase render time or texture memory] → Enforce source/complexity limits with fallback, bound caches, and rasterize at device scale; revisit background rendering only if measurements show a need.
- [Block child widgets could disturb text selection or keyboard scrolling] → Use the shared non-focusable child-anchor pattern from LaTeX and verify scrolling, selection, link activation, and accessibility manually.
- [Pure-Rust renderer crate APIs are young and may change] → Keep loose versions and a narrow adapter with unit tests around source recognition, adapter contract, theme keys, and fallback behavior.

## Migration Plan

No note or data migration. The capability is disabled by default, so existing notes with `mermaid` fences continue to render as ordinary code blocks until enabled. Rollback removes the capability module and adapter; notes remain plain Markdown and no generated image files exist in notebooks.

## Open Questions

None blocking for the specs. The exact pure-Rust Mermaid crate and its supported diagram-type list can be finalized during implementation while keeping the adapter contract and fallback behavior unchanged.
