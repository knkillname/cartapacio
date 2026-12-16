# Design

## Context

The Read view already has UI-independent typography and palette tokens in `src/theme/`, a GTK adapter in `src/app/style.rs`, and a semantic preview model in `src/document/preview.rs`. `ReadPalette::derive` derives roles from system foreground, background, and accent colors, and `PreviewTag` drives GTK text tags. Code blocks currently use one foreground color for all text, headings use neutral ink roles, and task markers render monochrome box glyphs.

The project uses strict Clippy lints, no new dependency requirement, and a 1000-line source-file limit. GNOME HIG guidance requires avoiding color-only cues, avoiding italic or oblique faces, respecting light/dark/high-contrast styles, and using relative sizes/system fonts.

## Goals / Non-Goals

**Goals:**

- Provide a colorblind-safe semantic Read-view palette for headings, syntax tokens, and task markers.
- Add dependency-free syntax tokenization for common fenced languages with exact byte preservation.
- Enforce contrast and high-contrast flattening in pure, headlessly tested theme code.
- Align emphasis and task states with GNOME HIG non-color cues.
- Keep parser, note format, capabilities, preferences, and GTK layout unchanged.

**Non-Goals:**

- Full Pygments language coverage or perfect lexical correctness for every language.
- Theming standard libadwaita widgets or task-row checkboxes with custom colors.
- Adding a syntax-highlighting preference, external lexer crate, or WebKit renderer.
- Moving app UI typography away from existing relative system-scaled tokens.

## Decisions

### 1. Extend the semantic palette rather than hard-code colors in GTK

Add `SyntaxPalette` to `src/theme/palette.rs` and extend `ReadPalette` with `heading`, `secondary_heading`, `syntax`, `task_checked`, and `task_unchecked`. Base anchors use Okabe-Ito colorblind-safe hues; every normal-theme role is passed through `Rgb::ensure_contrast` against its actual surface (page background for headings and task markers, code surface for syntax tokens). High-contrast derivation assigns every decorative role the system foreground and keeps the code surface equal to the page background.

**Alternatives considered:**
- Hard-coding Pygments light/dark themes in the GTK adapter: ignores custom system themes and high-contrast mode.
- Keeping grayscale and relying only on weight: safe but loses the requested hierarchy and language color.

### 2. Use a UI-independent single-pass tokenizer in the document domain

Add `src/document/syntax.rs` with a byte-preserving `highlight(language, code) -> Vec<SyntaxSpan>` function and `SyntaxRole` semantic tokens from `src/theme`. The tokenizer resolves language aliases, scans comments, strings, numbers, and identifiers once, and emits ordered disjoint spans. Preview rendering slices the original text around spans and adds `PreviewTag::Syntax(role)` to runs, so exact text, character offsets, and capability ordering stay unchanged.

**Alternatives considered:**
- Adding `syntect` or another highlighter dependency: heavier build and lock-file impact, unnecessary for common fenced blocks.
- Highlighting in the GTK adapter: would duplicate text segmentation and prevent headless parsing/offset tests.

### 3. Preserve non-color cues and HIG typography alignment

Headings use blue-tinted `InkRole::Heading` and `InkRole::HeadingSecondary` while retaining scale and weight hierarchy. Keywords use semibold weight in addition to color; links stay underlined; tasks use distinct `☒` cross and `☑` check glyphs; code stays monospace. Emphasis drops italics entirely and uses medium weight with secondary ink, following HIG guidance and staying distinct from bold strong text.

### 4. Architecture and SOLID/DRY/KISS view

```mermaid
classDiagram
    class Rgb {
        +ensure_contrast(bg, ratio)
    }
    class ReadPalette {
        +derive(fg, bg, accent, highContrast)
        +ink(role)
    }
    class SyntaxPalette {
        +color(role)
    }
    class SyntaxDomain {
        +highlight(language, code)
    }
    class PreviewDomain {
        +renderRuns()
    }
    class GtkAdapter {
        +resolve()
        +configureTag()
    }
    class ThemeSpec {
        <<interface>>
        +semanticRoles()
    }

    Rgb <.. ReadPalette : uses
    ReadPalette *-- SyntaxPalette : owns
    ThemeSpec <|.. ReadPalette : implements
    SyntaxDomain --> PreviewDomain : spans feed runs
    PreviewDomain --> GtkAdapter : semantic tags
    GtkAdapter --> ThemeSpec : reads tokens
    GtkAdapter --> SyntaxPalette : reads colors
```

- **Single responsibility:** color derivation and contrast policy live in `theme`; language scanning lives in `document::syntax`; run composition lives in `document::preview`; GTK tag styling lives in `app::style`.
- **Open/closed and dependency inversion:** new token roles flow through semantic enums and palette lookup rather than hard-coded widget branches; capabilities still see only `PreviewContext`.
- **DRY:** one palette and one `SyntaxRole` enum feed preview tags and GTK tags, with tests asserting contrast and distinctness in one place.
- **KISS:** extend existing preview runs and GtkTextTags; no new parser dependency, widget replacement, or preference surface.

### 5. Runtime flow

```mermaid
sequenceDiagram
    participant Markdown as Markdown parser
    participant Preview as Preview renderer
    participant Syntax as Syntax tokenizer
    participant Style as GTK style adapter
    participant View as Read TextView

    Markdown->>Preview: CodeBlock(language, text)
    Preview->>Syntax: highlight(language, text)
    Syntax-->>Preview: ordered SyntaxSpans
    Preview-->>View: PreviewRuns with CodeBlock/Syntax tags
    Style->>View: configure foreground from ReadPalette
    View-->>View: selectable exact source text
```

## Risks / Trade-offs

- A lightweight lexer cannot match every language construct exactly → preserve all bytes, keep spans non-overlapping, and fall back cleanly to plain code for unsupported languages; tests cover representative constructs and Unicode.
- Colorblind-safe anchors can have low raw contrast on light surfaces → derive every role through contrast enforcement; tests assert >= 4.5:1 against its active surface.
- Setting token foreground on syntax tags alongside code-block tags depends on GTK tag priority → every syntax run carries `CodeBlock` before `Syntax`, and a code-block tag is created first when present; behavior remains monochrome in high contrast and fallback paths.
- New label glyphs (`☒`) must be present in system fonts → use standard Unicode ballot-box symbols and keep text fallback behavior; verify visually in the host font stack.
- Existing specs documented true italic emphasis when available → update the delta specs and documentation to match strict HIG no-italic guidance.

## Migration Plan

No data or note-format migration is required. Implement theme and syntax token layers with tests, wire preview runs and GTK styling, update documentation and verification guidance, then run the strict verification suite. Rollback is a normal revert because notes, preferences, and storage are untouched.

## Open Questions

- Exact host-font rendering of `☒`/`☑` and visual tuning of blue heading saturation will be confirmed during manual `GSK_RENDERER=cairo cargo run` verification; contrast and shape guarantees are already enforced by tests.
