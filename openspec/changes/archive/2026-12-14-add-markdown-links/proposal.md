# Proposal

## Why

Cartapacio renders strict Markdown links in preview, but users cannot yet follow links between notes or open external links, and renaming or moving a note leaves links pointing to its old path. Notebook navigation depends on working links, using standard Markdown link syntax rather than CamelCase auto-links. This links change follows the notebook core changes and the editor, and applies HIG guidance for accessible links, browsing history controls, destination tooltips, and non-disruptive feedback.

## What Changes

- Make standard inline Markdown links in the preview interactive: relative `.md` links open notes inside Cartapacio, and `http`, `https`, and `mailto` links open with the system handler.
- Follow HIG pointer, keyboard, and browsing guidance: links are activatable by single click or Enter when the text cursor is on them, always visibly underlined with a destination tooltip, and internal link navigation supports Back and Forward header bar controls with `Alt+←` and `Alt+→`.
- Resolve relative note links from the containing note's folder within the notebook root, showing a brief toast error for missing or escaping targets without changing the open note.
- Keep CamelCase words, bare URLs, and other plain text non-interactive; only Markdown links are followed.
- When a note is renamed or moved, rewrite relative `.md` destinations in inline Markdown links in all other notes so they point to the new location.
- Preserve link labels, optional titles, and all unrelated bytes during rewrites, and leave external, broken, or unrelated links untouched.

## Capabilities

### New Capabilities

- `markdown-links`: Following strict Markdown links inside notes with keyboard and pointer support, browsing history for internal links, opening external links, and keeping relative note links valid after rename or move.

### Modified Capabilities

None.

## Impact

- Extends the Markdown document model and preview wiring from the notebook core changes, and adds note navigation history with Back/Forward header bar controls following the HIG browsing pattern.
- Adds a UI-independent link resolver and link rewriter and hooks them into the notebook rename and move operations.
- Uses short toast feedback for non-critical link errors and updates README notes about linking; adds unit tests for link resolution, rewriting, and history. No new system library is expected.

## Design Principles

### SOLID: isolated link logic with explicit dependencies

```mermaid
flowchart LR
    subgraph UI["UI layer"]
        P[Preview link activation]
        N[Notebook actions]
    end
    subgraph CORE["Core layer"]
        R[Link resolver]
        W[Link rewriter]
        M[Markdown link model]
        B[Notebook workspace]
    end
    FS[(Notebook files)]
    P --> R
    N --> B
    B --> W
    R --> M
    W --> M
    W --> FS
    B --> FS
```

The resolver owns target classification and path containment, the rewriter owns destination replacement, and the notebook workspace remains responsible for file operations. Link logic does not depend on GTK, and the preview only passes activated destinations to the resolver.

### DRY: one link model for navigation and rewriting

```mermaid
flowchart TD
    A[Markdown note body] --> P[Strict Markdown parser]
    P --> L[Link entries with destination and byte span]
    L --> R[Resolver: internal, external, or unsupported]
    L --> W[Rewriter on rename or move]
    R --> O[Open note or system handler]
    W --> F[Atomic note writes]
```

The parser produces one link representation that both preview activation and rename/move rewriting consume, so navigation and rewriting always agree on what counts as a link and where its destination is.

### KISS: relative paths resolved from the note, no link index

```mermaid
flowchart LR
    L[Link destination] --> C{Relative .md path?}
    C -->|yes| R[Resolve from current note folder]
    C -->|http / https / mailto| E[System handler]
    R --> T[Check target inside notebook]
    T -->|exists| O[Open note]
    T -->|missing or outside| D[Show error]
```

Links are resolved on demand from the note's own folder with lexical path normalization. There is no link database, background index, or custom link syntax to maintain.
