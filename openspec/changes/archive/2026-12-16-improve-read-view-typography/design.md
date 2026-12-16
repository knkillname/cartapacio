# Design

## Context

See `proposal.md` for motivation. The current Read view is a `GtkTextView` whose semantic `PreviewTag` values are mapped lazily to `GtkTextTag`s in `src/app/preview_view.rs`, with all text inside the shared 720-pixel content clamp and 12-pixel margins. Theme information is split between `GtkTextView` foreground and a hard-coded background in `read_preview_context`, math renders at a fixed 24-pixel base size, Mermaid forces `sans-serif`, and existing tag configuration is only applied when a tag is first created.

The project's specs require system fonts or relative scaling, readable measure, high-contrast readability without color-only cues, theme and scale refresh for math and Mermaid, and UI-independent capability modules that do not depend on GTK. The target is GTK 4 / libadwaita with dynamically linked system libraries and no new dependencies.

## Goals / Non-Goals

**Goals:**

- Define one semantic typography and palette token source for the Read view, shared by text tags, block treatments, math, and Mermaid.
- Keep the text rendering model and capability boundaries intact while making Read-view typography responsive to system text size, theme, contrast mode, and display scale.
- Keep the Edit view wide enough for Markdown source while giving Read view an editorial measure and rhythm.
- Keep all behavior testable through pure token/contrast helpers and manual GTK verification.

**Non-Goals:**

- Replacing `GtkTextView` with WebKit, a custom TeX layout engine, or a new rendering dependency.
- Adding a reading typeface preference or bundling fonts.
- Changing note storage, Markdown parsing, capability registration, or adding new capabilities.
- Implementing microtypography such as hyphenation, justification, optical margin alignment, or true small caps.

## Decisions

### 1. Separate pure typography tokens from the GTK adapter

Introduce a UI-independent `src/typography.rs` module in the library for the token model: relative heading scales, weights, spacing values, reading-column target, line-height factor, and palette role definitions. It exposes semantic roles (`Body`, `Heading(level)`, `Emphasis`, `Strong`, `CodeSpan`, `CodeBlock`, `BlockQuote`, `ListMarker`, `Link`, `Rule`) and pure helpers for heading scale selection, palette derivation/blending, contrast fallback, and high-contrast flattening.

Add a GTK-facing `src/app/typography.rs` adapter that resolves the active libadwaita palette and system font metrics, builds a concrete token set, and applies it to the Read-view buffer tags, CSS classes, margins, and rule widgets. This keeps SOLID separation between token policy and GTK application, gives DRY reuse to math/Mermaid through a shared context, and keeps the KISS approach of extending the existing `GtkTextView` rather than replacing it.

**Alternatives considered:**

- Putting all styling constants directly in `preview_view.rs`: fewer files, but duplicates theme math/Mermaid colors and cannot be unit-tested without GTK.
- Replacing `GtkTextView` with a web view or custom layout engine: better TeX microtypography, but high cost in accessibility, selection, links, dependencies, and HIG fit.

### 2. Use an editorial token scale within HIG constraints

Baseline token values, expressed relatively to the system body font size and tunable within the spec ranges:

- Body: relative scale `1.0`, weight regular, line-height factor `1.45–1.5`, relaxed paragraph spacing.
- Headings: H1 `1.75`, H2 `1.40`, H3 `1.20` with bold weight; H4–H6 at body scale distinguished by weight and primary/secondary ink instead of near-duplicate sizes. Heading space above is larger than space below.
- Emphasis: use the system sans-serif family's true italic face when the font map exposes one; otherwise use a controlled medium/secondary-ink treatment that differs from bold `Strong`. Never request a synthetic oblique.
- Code: system monospace family, `0.9em` for inline code and `0.88em` for blocks, with a subtle theme surface and inset for blocks.
- Lists and quotes: list markers in secondary ink with hanging indentation; quotes with an inset left rule and consistent block inset.
- Measure: a dedicated Read-view clamp around 600 logical pixels with `24–32px` horizontal margins and `32–40px` vertical padding, targeting roughly 66–72 characters per line at normal system text size. Edit view retains the wider source-editing clamp.

GTK CSS attached to the Read-view widget supplies relative line height and view-level styling; `GtkTextTag` properties supply run-level family, scale, weight, foreground/background, margins, and paragraph spacing. Token updates are applied to existing tags as well as new ones so theme, contrast, and text-size changes never leave stale tag state.

### 3. Resolve semantic colors from the active theme

The GTK adapter resolves concrete colors for primary ink, secondary ink, link accent, subtle code surface, and rule/border from the active libadwaita style context, with safe derivation from foreground/background only as a fallback. Pure palette helpers blend and validate contrast targets (at least 4.5:1 for body text and 3:1 for large/structural elements) and flatten all decorative roles to system foreground/background in high-contrast mode.

Links always keep underlining in addition to accent color. Code keeps monospace plus surface, quotes keep a rule plus inset, and high-contrast rules use foreground borders rather than subtle tints.

**Alternatives considered:**

- Hard-coding hex colors for light/dark: simpler, but ignores custom system themes and caused the current math/Mermaid background drift.
- Using only widget opacity/dim classes for secondary text: less controllable for Pango tags and harder to validate contrast.

### 4. Render thematic breaks as widgets without changing the preview model

The parser/preview model keeps emitting the existing `PreviewTag::ThematicBreak` run and textual fallback. During GTK `apply_preview`, a run carrying that tag is replaced with a non-focusable horizontal rule widget anchored at the run position, using the same child-anchor and adjusted-heading-offset mechanism already used for SVG elements. The model's text length and heading offsets remain contract-compatible while Read view displays a real rule instead of box-drawing characters.

### 5. Share one typography snapshot with math and Mermaid

Extend `PreviewContext` with the effective body font size in logical pixels and the resolved system UI font family. The Read view builds this context together with the active palette and passes it to capability renderers:

- Math uses the context body size instead of the fixed 24-pixel base so inline formulas match surrounding text scale and baseline; display math keeps the display layout style at the same body scale. Math cache keys include the quantized effective font size in addition to TeX source, display mode, foreground, and device scale.
- Mermaid theme adaptation uses the context font family instead of `sans-serif` and shares the same background/foreground/contrast palette. Mermaid cache keys include the font family in addition to source, theme colors, and scale.

Existing capability interfaces stay behind their renderer traits so core capability modules remain GTK-independent.

### 6. Architecture and SOLID/DRY/KISS view

```mermaid
classDiagram
    class ReadTypography {
        +bodyFontSize
        +headingScale(level)
        +measure
        +spacing(role)
    }
    class ReadPalette {
        +ink
        +secondaryInk
        +link
        +codeSurface
        +rule
        +forTheme(theme, highContrast)
    }
    class ReadViewStyler {
        +resolveTokens()
        +applyTags(buffer, view)
        +buildContext()
    }
    class PreviewContext {
        +foregroundColor
        +backgroundColor
        +highContrast
        +scale
        +bodyFontSize
        +fontFamily
    }
    class MathRenderer {
        <<interface>>
        +render(tex, display, color, fontSize)
    }
    class MermaidRenderer {
        <<interface>>
        +render(source, palette)
    }
    class MathCapability
    class MermaidCapability

    ReadViewStyler --> ReadTypography : uses
    ReadViewStyler --> ReadPalette : resolves
    ReadViewStyler --> PreviewContext : builds
    PreviewContext --> MathCapability : passes tokens
    PreviewContext --> MermaidCapability : passes tokens
    MathCapability --> MathRenderer : depends on abstraction
    MermaidCapability --> MermaidRenderer : depends on abstraction
```

- **Single responsibility**: pure token definitions and palette math live outside GTK; the GTK adapter applies them; capabilities remain responsible only for their own rendering.
- **Open/closed and dependency inversion**: capabilities consume a shared context through renderer traits, so new capabilities can opt into the typography tokens without changing the token layer or importing GTK.
- **DRY**: one palette and typography source feeds text tags, rule widgets, math, and Mermaid; no separate hard-coded page background or fixed font family remains.
- **KISS**: reuse `GtkTextView`, `GtkTextTag`, child anchors, and `PreviewContext`; no new rendering engine or dependency.

### 7. Refresh flow

```mermaid
sequenceDiagram
    participant System as Theme / Text Settings
    participant UI as ShellUi
    participant Styler as ReadViewStyler
    participant View as Read TextView
    participant Caps as Math and Mermaid

    System->>UI: theme, contrast, text size, or scale changes
    UI->>Styler: resolve tokens and palette
    Styler->>View: update existing tags, CSS, margins
    UI->>View: re-render document
    View->>Caps: build PreviewContext with palette and font metrics
    Caps-->>View: refreshed math and Mermaid elements
```

`connect_presentation_changes` also observes system font/text-size changes in addition to dark, contrast, and scale changes so the Read view refreshes with the new tokens.

## Risks / Trade-offs

- `GtkTextTag` cannot express every paragraph or microtypographic property, and CSS line-height support must be confirmed against the dynamically linked GTK version → use relative CSS line-height with tag-level spacing fallback, and tune only within the spec ranges during host visual verification.
- Resolving all libadwaita named colors from Rust may not expose every role directly → isolate palette resolution in the GTK adapter, fall back to widget foreground and contrast-safe blending, and unit-test palette math with explicit inputs.
- Detecting true italic or semibold faces depends on fonts installed in the environment → query the Pango font map for an actual face and use a secondary-ink fallback when unavailable; never allow synthetic obliques.
- Replacing the thematic-break run with a child anchor changes rendered character length → rely on the existing actual-length heading adjustment and add tests covering headings after a rule and selection/offset behavior.
- Fixed pixel width clamps interact with large text settings → keep the reading clamp relative enough to remain readable and verify large-text and narrow-window scenarios manually.
- Theme/text-size changes can leave stale tags or cached SVGs if not included in refresh paths → reapply tokens to existing tags on re-render and include effective font size/font family in capability cache keys.

## Migration Plan

No data or note-format migration is required. Implement in stages: pure typography/palette tokens and tests; GTK tag/CSS/margins and rule widget; shared preview context and math/Mermaid adaptation; documentation and manual verification. Rollback is a normal revert of the change because notes, preferences, and capability registration are untouched.

## Open Questions

- Final tuning of exact spacing values and the logical-pixel clamp width will be confirmed during visual verification on the host desktop, within the design and spec ranges.
