# Proposal

## Why

The Read view currently renders all Markdown content in a grayscale palette. Although that avoids color-only cues, it leaves headings visually flat, discards language information in fenced code blocks, and does not give task states a clear colorblind-safe visual language. A deliberate palette based on colorblind-safe hues, combined with GNOME Human Interface Guidelines accessibility rules, can add meaningful color without depending on color alone.

## What Changes

- Replace the restrained grayscale Read-view accents with a colorblind-safe semantic palette derived from the active system theme: blue-tinted headings, distinct semantic syntax token colors, and vermillion/green task markers.
- Highlight fenced code blocks with a dependency-free, UI-independent tokenizer for common languages, preserving every source byte and falling back to plain monospace code for unknown or language-less blocks.
- Render pending task markers as red crosses and completed task markers as green checks, keeping distinct `☒`/`☑` shapes so color is never the sole cue.
- Keep every palette role contrast-checked against its active surface in light and dark themes, and flatten decorative colors to system foreground/background in high-contrast mode while preserving weight, shape, underline, border, and monospace cues.
- Align emphasis with GNOME HIG by avoiding italic and oblique faces entirely and using a non-italic weight/secondary-ink treatment distinct from strong text.
- Update the user guide, task documentation, manual UI verification guidance, and specification deltas for the new typography and color behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-editor`: Extend Read-view typography and semantic theme colors with colorblind-safe headings, syntax highlighting, non-italic emphasis, contrast enforcement, and high-contrast flattening.
- `task-tracking`: Clarify that Read-view task checkboxes use distinct cross/check shapes and colorblind-safe pending/completed colors without relying on color alone.

## Impact

Affected code includes the UI-independent theme palette and typography tokens (`src/theme/`), a new syntax tokenizer (`src/document/syntax.rs`), preview rendering in `src/document/preview.rs`, and the GTK Read-view adapter (`src/app/style.rs`, `src/app/read_view.rs`). Note storage, parser baselines, capability registry, preferences, and dependencies remain unchanged.

```mermaid
classDiagram
    class ReadPalette {
        +ink
        +secondaryInk
        +heading
        +secondaryHeading
        +syntax
        +taskChecked
        +taskUnchecked
        +derive(fg, bg, accent, highContrast)
    }
    class SyntaxPalette {
        +color(role)
    }
    class SyntaxTokenizer {
        +highlight(language, code)
    }
    class PreviewRenderer {
        +renderRuns()
    }
    class GtkStyleAdapter {
        +configureTag(tag, previewTag)
    }
    class PreviewTag {
        +Heading(level)
        +CodeBlock
        +Syntax(role)
        +TaskMarker(checked)
    }

    ReadPalette --> SyntaxPalette : composes
    PreviewRenderer --> SyntaxTokenizer : asks spans
    PreviewRenderer --> PreviewTag : emits semantic roles
    GtkStyleAdapter --> ReadPalette : reads colors
    GtkStyleAdapter --> PreviewTag : maps roles
    SyntaxTokenizer --> PreviewTag : supplies roles
```

The design keeps a single source of semantic tokens (DRY), separates pure color/token policy from GTK application (SOLID single responsibility and dependency inversion), and extends existing preview tags and palette derivation instead of introducing a rendering engine or dependency (KISS).
