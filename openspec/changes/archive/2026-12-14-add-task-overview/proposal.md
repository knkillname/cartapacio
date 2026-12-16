# Proposal

## Why

Notebook apps commonly support task lists across notes. Cartapacio already stores notes as Markdown with YAML front matter and can edit and save them, so tasks can be plain Markdown checkbox list items. This task change adds a single view that gathers pending tasks from every note and lets the user complete them without adding a separate task database, following HIG list-view, accessibility, typography, placeholder, and toast patterns.

## What Changes

- Recognize Markdown task list items using `[ ]` for pending and `[x]` or `[X]` for done, ignoring task-like lines inside fenced code blocks.
- Add a Tasks toggle control in the header bar and a Tasks view using the HIG list-view pattern that gathers every unchecked task from all notes in the active notebook, showing task text and source note title, with a symbolic placeholder page when nothing is pending.
- Activating a task with a single click opens its source note in the content area and selects it in the sidebar; toggling its checkbox writes `[x]` into the source note through the normal note save path and removes it from the pending list.
- Keep task toggling safe: preserve all other note content and metadata, update the note timestamp, and report failures with a brief toast without losing the task on write failure.
- Render task list items in the preview with distinct checked and unchecked shapes while keeping raw Markdown in the editor, following HIG accessibility, list-view, typography, writing-style, and keyboard guidance.

## Capabilities

### New Capabilities

- `task-tracking`: Recognizing Markdown task list items, aggregating pending tasks across notes in an accessible list view, navigating to their source notes, and completing tasks from the task view.

### Modified Capabilities

None.

## Impact

- Adds a UI-independent task module and wires a HIG Tasks list view and header bar toggle into the existing interface, reusing note loading, metadata handling, toasts, and atomic saves.
- Extends the Markdown preview pipeline with task-list rendering without adding CamelCase or automatic non-Markdown link behavior.
- Adds unit tests for task extraction, toggling, and preservation behavior, and updates README notes. No new system library or crate is expected.

## Design Principles

### SOLID: task policy isolated from UI and file mechanics

```mermaid
flowchart LR
    subgraph UI["UI layer"]
        V[Tasks view]
        P[Preview task rendering]
    end
    subgraph CORE["Core layer"]
        T[Task extraction and toggling]
        M[Markdown task parsing]
        N[Notebook and note save]
    end
    FS[(Notebook files)]
    V --> T
    P --> M
    T --> M
    T --> N
    N --> FS
```

Task extraction and toggling live in a UI-independent module. The view renders task rows and forwards actions, while file scanning, metadata preservation, and atomic writes stay in the existing notebook and note modules.

### DRY: one task parser for preview, listing, and toggling

```mermaid
flowchart TD
    A[Note Markdown body] --> P[Shared Markdown task parser]
    P --> L[Task entries with checked state, text, and marker span]
    L --> V[Pending task list]
    L --> R[Preview task rendering]
    L --> W[Toggle marker span through note save path]
    W --> A
```

The same parser options and marker locations drive preview rendering, the aggregated pending list, and the exact source edit that completes a task, so all three views agree on what counts as a task.

### KISS: derive tasks on demand from plain files

```mermaid
flowchart LR
    O[Open Tasks view] --> S[Scan current notes]
    S --> T[Collect unchecked markers]
    T --> L[List tasks grouped by source note]
    L --> C[Check a task]
    C --> W[Replace marker byte range and save note]
    W --> S
```

There is no task database or background index. The view reads the current files when opened or refreshed, and completing a task changes only the checkbox marker in its source note.
