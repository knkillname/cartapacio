# Proposal

## Why

Notebook apps commonly include a daily journal for dated entries. Cartapacio's core can already create and edit ordinary Markdown notes, so journal entries can be ordinary notes placed in a predictable date hierarchy. This journal change adds journal actions without introducing a separate note format or storage system, following HIG menu, action-dialog, keyboard, and toast feedback patterns.

## What Changes

- Store journal notes under `Journal/YYYY/MM/YYYY-MM-DD.md` inside the active notebook, creating missing year and month folders as needed.
- Add a Today's Journal action in the primary menu above the sidebar list with the mnemonic shortcut `Ctrl+J`, creating today's note with the date as its title and managed front matter when missing, or opening it unchanged when it already exists.
- Add a Journal for Date… action that opens a HIG modal action dialog with a calendar, Cancel before the affirmative Open button, initial focus on the calendar, Esc cancelling, and Return confirming.
- Show journal notes as normal nested notes in the existing sidebar and use the existing editor, preview, save, and HIG feedback behavior.
- Report journal open or creation failures with a brief toast without changing the current open note.

## Capabilities

### New Capabilities

- `journal`: Opening today's journal note or a note for a chosen date through accessible HIG menu/dialog controls, creating dated notes under `Journal/YYYY/MM/YYYY-MM-DD.md`, and integrating them with the notebook.

### Modified Capabilities

None.

## Impact

- Adds a UI-independent journal module and wires journal actions into the primary menu above the sidebar list and a HIG calendar action dialog.
- Reuses the notebook workspace, note codec, editor, unsaved-changes guard, and toast overlay from previous changes; adds unit tests for journal paths and note creation.
- Updates README notes on the journal location, actions, `Ctrl+J`, and dialog keyboard behavior. No new system library is expected; date handling uses the timestamp crate already introduced by the core change.

## Design Principles

### SOLID: journal policy separated from note and file mechanics

```mermaid
flowchart LR
    subgraph UI["UI layer"]
        A[Journal actions and calendar]
    end
    subgraph CORE["Core layer"]
        J[Journal date and path policy]
        N[Notebook workspace]
        C[Note codec]
    end
    FS[(Notebook files)]
    A --> J
    J --> N
    N --> C
    N --> FS
```

The journal module only converts a date into a journal location and title and coordinates open-or-create behavior. It delegates file scanning, note creation, and metadata writing to the existing notebook workspace and note codec.

### DRY: one date-to-path rule for today and picked dates

```mermaid
flowchart TD
    D[Selected date or today] --> J[Journal path and title helper]
    J --> P[Journal/YYYY/MM/YYYY-MM-DD.md]
    P --> O{Note exists?}
    O -->|yes| L[Load existing note unchanged]
    O -->|no| C[Create note through note codec]
    C --> L
    L --> U[Open in existing editor and sidebar]
```

Today's action and the date picker share the same date conversion, path rule, existence check, and note creation path, so opening a date behaves identically whichever entry point is used.

### KISS: dated notes are ordinary notebook notes

```mermaid
flowchart LR
    J[Journal entry] --> F[Plain Markdown file in folder hierarchy]
    F --> S[Sidebar nested sections]
    F --> E[Existing editor, preview, and save]
    J --> M[Managed YAML front matter]
```

There is no separate journal database or special editor mode. A journal entry is an ordinary `.md` note with managed metadata, stored in ordinary folders, which keeps the feature small and compatible with manual file editing.
