# Proposal

## Why

The Read view currently uses inherited system defaults inside a 720-pixel column with ad-hoc text tags, producing overly long lines, a flat heading hierarchy, synthetic emphasis, inconsistent theme colors, and math and Mermaid elements whose typography is disconnected from the page. A deliberate typographic system following the GNOME Human Interface Guidelines and Robert Bringhurst's editorial principles will make pages feel like carefully composed documents while preserving native fonts, relative scaling, theme integration, and accessibility.

## What Changes

- Introduce a Read-view typographic token system for body text, headings, measure, leading, vertical rhythm, semantic colors, and code, quote, list, link, and rule treatments derived from the active libadwaita theme.
- Narrow the Read view to a comfortable reading measure with more generous margins while keeping the Edit view wide enough for Markdown source.
- Configure Read-view text formatting from tokens: four clearly distinct heading size steps with weight and color variants for deeper levels, relative sizes anchored to the system text scale, true italics only when available (otherwise controlled weight), and no hard-coded font families or point sizes.
- Apply semantic color roles for ink, secondary ink, link accent, subtle code surfaces, and borders or rules, keeping links underlined and flattening decoration to foreground/background and non-color cues in high-contrast mode.
- Replace the textual thematic-break characters with a real rendered rule and give code blocks, block quotes, and lists consistent block-level treatments.
- Share one palette and typography context across the Read view, LaTeX math, and Mermaid diagrams so inline formulas match body scale and baseline, display formulas follow the document hierarchy, Mermaid labels use the system font family, and the page background comes from the active theme instead of a hard-coded color.
- Document the typographic roles and add automated and manual verification for light, dark, high-contrast, large-text, and narrow-window behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-editor`: Extend the readable adaptive layout requirement into a complete Read-view typographic system covering measure, relative hierarchy, semantic colors, block treatments, and accessibility.
- `latex-math`: Align rendered formula sizing, baseline, theme palette, and cache keys with the Read-view typographic tokens.
- `mermaid-diagrams`: Align diagram label font, theme palette, and cache keys with the Read-view typographic tokens.

## Impact

Affected code includes the GTK Read-view renderer and widget construction (`src/app/preview_view.rs`, `src/app/widgets.rs`, `src/app.rs`), a new UI-independent typography token module (`src/typography.rs`) and its GTK adapter (`src/app/typography.rs`), and the math and Mermaid capability adapters and caches (`src/capabilities/math.rs`, `math_renderer.rs`, `mermaid.rs`, `mermaid_renderer.rs`). Unit tests, manual UI verification guidance, and the reading user guide are updated. The note format, storage, capability registry, and dependencies remain unchanged, and no new user preference is added.
