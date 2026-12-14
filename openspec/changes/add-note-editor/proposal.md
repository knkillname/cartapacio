# Proposal

## Why

The notebook shell and note format exist, but users still cannot open a note, read or change its Markdown body, preview it, or save changes. This third notebook-core change adds the editing workflow and the unsaved-changes protection needed before note management actions are introduced.

## What Changes

- Selecting a note in the sidebar loads it through the note codec and shows its Markdown source in the content area, using the YAML title when present and the file stem otherwise.
- Show a clear error state for a note with malformed front matter without modifying the file, and indicate the active note in the sidebar.
- Provide a toggle between the Markdown source editor and a read-only preview rendered from the strict Markdown document model; the preview reflects current unsaved text and excludes front matter metadata.
- Add an explicit Save action in the header bar and with `Ctrl+S`, writing through the atomic note save path, preserving unknown metadata and refreshing `updated`.
- Guard unsaved changes with Save, Discard, and Cancel choices when opening another note or closing the window.
- Expose editor and preview controls with accessible names, header bar tooltips, HIG dialog button order, readable maximum-width content layout, system typography/relative scaling, and clear save error feedback that keeps the current buffer intact.
- Follow GNOME HIG accessibility, adaptive, keyboard, typography, and dialog guidance for the editing workflow.

Out of scope for this change: creating, renaming, moving, or deleting notes, link activation, journal actions, and tasks.

## Capabilities

### New Capabilities

- `note-editor`: Opening notes in the sidebar, editing Markdown source, toggling the strict Markdown preview, saving changes, handling malformed notes, displaying note titles, and guarding unsaved changes.

### Modified Capabilities

None.

## Impact

- Extends the application UI and state from `build-notebook-shell` to use `note` and `markdown` modules from `add-note-format`.
- Adds preview rendering from the document model to GTK text tags, editor state, save wiring, and unsaved-changes dialogs.
- Adds unit tests for preview document conversion and README usage notes. No new crate or system library is expected. UI copy and controls follow GNOME HIG capitalization, ellipsis, tooltip, and accessibility conventions.

## Design Principles

### SOLID: editing UI depends on the note codec and document model

```mermaid
flowchart LR
    subgraph UI["UI layer"]
        S[Sidebar selection]
        E[Editor and preview]
        G[Unsaved guard and dialogs]
    end
    subgraph CORE["Core library"]
        C[Note codec]
        M[Markdown document model]
    end
    FS[(Notebook files)]
    S --> C
    E --> C
    E --> M
    G --> C
    C --> FS
```

The editor UI coordinates widgets and navigation, while the note codec owns file format and timestamps and the Markdown model owns body structure. The preview only maps an already-parsed document to text tags.

### DRY: one note load and save path for every view

```mermaid
flowchart TD
    F[Note file] --> C[Note codec]
    C --> T[Metadata and display title]
    C --> B[Markdown body]
    B --> M[Strict Markdown parser]
    M --> P[Preview document model]
    P --> V[Preview text tags]
    B --> E[Editor buffer]
    E --> S[Save through note codec]
    C --> S
    S --> F
```

Sidebar title, editor text, preview content, and save all use the same decoded note and serialization path, so metadata and body rules stay consistent.

### KISS: one source editor, derived preview, explicit save

```mermaid
flowchart LR
    E[Markdown editor buffer] -->|toggle preview| P[Re-render preview from current text]
    P -->|toggle editor| E
    E -->|Ctrl+S or Save| W[Atomic note write]
    E -->|switch or close while modified| D[Save / Discard / Cancel]
```

The editor is a plain text view and the preview is derived on demand from its current text. Saving is explicit and the unsaved guard is a single pending navigation or close action, avoiding autosave timers and duplicated draft storage.
