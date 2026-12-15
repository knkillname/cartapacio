# Proposal

## Why

Mermaid diagrams are a common way to keep architecture and process diagrams as plain text in Markdown notes. Today a fenced `mermaid` block renders as a monospaced code block. Rendering diagrams requires a parser hook, an embedded scalable preview element, theming, caching, and safe error fallbacks; the capability framework and LaTeX change's SVG preview element support make this an opt-in capability without a browser or Node.js runtime.

## What Changes

- Add the `mermaid` capability, disabled by default, with a generated Preferences row labeled `Mermaid Diagrams` and a description explaining fenced diagram rendering.
- When `mermaid` is enabled, recognize fenced code blocks whose info string is `mermaid` (trimmed and case-insensitive) in Read view and render their source as a scalable diagram embedded in the document flow instead of as code.
- Use a pure-Rust Mermaid-to-SVG renderer isolated behind an internal adapter, rasterize SVG for GTK with HiDPI and responsive-width handling, and apply readable theme foreground/background colors for light, dark, and high-contrast modes.
- Provide accessible diagram labels derived from the Mermaid source and preserve keyboard scrolling, text selection, and surrounding Read view navigation.
- Cache rendered diagrams by Mermaid source, theme, and scale so unchanged diagrams are not re-rendered on every Read view update.
- Fall back safely when Mermaid source is malformed or uses unsupported syntax: display the original fenced code block and a brief non-fatal inline notice, leave the note unchanged, and never panic or block the application.
- Keep Edit view and disabled configurations showing the original fenced Mermaid source as a normal code block.
- Cover block recognition, rendering, theming, caching, fallback, and disabled behavior with unit tests and document the capability in `README.md`.

## Capabilities

### New Capabilities

- `mermaid-diagrams`: Toggleable Read-view Mermaid fenced-block diagram rendering, theming, accessibility, caching, and safe fallback behavior.

### Modified Capabilities

None. The framework capability owns enablement and preview extension contracts; `mermaid-diagrams` owns diagram recognition and rendering behavior.

## Impact

- Adds `src/capabilities/mermaid.rs` with source recognition, render adapter, cache keys, SVG output, and fallback results, plus unit tests and rustdoc coverage.
- Reuses the declarative preview extension elements and generic embedded SVG renderer introduced by `add-latex-math`; implementation order places this change after the framework and LaTeX changes.
- Adds a loose dependency on a pure-Rust Mermaid renderer with no Node.js, Chromium, external commands, network access, or new system libraries; the renderer stays isolated behind an internal adapter.
- Adds no note format or front matter changes; all supported configurations preserve the original Markdown source bytes.

## Design Principles

### SOLID: diagram capability isolated from Markdown and GTK

```mermaid
flowchart TD
    Capability[capabilities::mermaid] --> Detect[Detect fenced mermaid block]
    Detect --> Adapter[Mermaid renderer adapter]
    Adapter --> Svg[SVG result or typed error]
    Svg --> Element[PreviewExtension::Svg element]
    Element --> Preview[Preview model]
    Preview --> Generic[Generic SVG element renderer]
    Generic --> Read[Read view]
```

The Mermaid capability owns recognition, rendering, theming inputs, and cache keys. The Markdown parser continues to emit ordinary fenced code blocks, and the GTK layer only renders declarative SVG elements, so neither layer depends on Mermaid-specific details.

### DRY: reuse the shared embedded-element pipeline

```mermaid
flowchart LR
    Math[Math capability] --> Svg[PreviewExtension::Svg]
    Mermaid[Mermaid capability] --> Svg
    Svg --> Raster[Shared rasterizer and texture cache]
    Raster --> View[Read view widget]
    View --> Theme[Shared theme color and scale inputs]
    View --> A11y[Shared accessible image presentation]
```

Both formula and diagram capabilities produce the same declarative SVG element, rasterization step, theme handling, and accessible presentation. Only source extraction and SVG generation are Mermaid-specific.

### KISS: pure-Rust diagram pipeline with code-block fallback

```mermaid
flowchart TB
    Fence[Markdown fenced block] --> Enabled{Capability enabled?}
    Enabled -->|No| Code[Code block]
    Enabled -->|Yes| Render[Mermaid to SVG]
    Render -->|Success| Image[Embedded diagram]
    Render -->|Error| Fallback[Original code block plus notice]
```

The capability is a thin, deterministic transformation from fenced source to SVG or a fallback code block, with no external process lifecycle, browser embedding, or background daemon to manage.
