# Proposal

## Why

The note actions `Rename…`, `Move…`, and `Delete` are currently available only from the header bar Note Menu, which appears only when a note is open and always targets the open note. In a notebook with nested folders, users expect to manage a note directly from its sidebar row with a secondary click or keyboard context-menu shortcut without first opening it or hunting for the header menu.

## What Changes

- Add a context menu to sidebar note rows, opened by secondary click or the keyboard Menu key / `Shift+F10`.
- Show the same `Rename…`, `Move…`, and `Delete` actions in the context menu and in the existing header bar Note Menu.
- Target the note row that opened the context menu, even when it is not the currently open note.
- Reuse the existing rename, move, delete, unsaved-changes guard, inline validation, undo toast, feedback, and sidebar refresh flows rather than duplicating note-management behavior.
- Add a folder row context menu with `New Note in Folder…`, targeting that folder without changing the open note.
- Show an actionable Empty Folder placeholder with `New Note…` when an empty folder is selected and no note is open.
- Keep the header bar Note Menu behavior unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-management`: Add sidebar note and folder context menu requirements covering pointer/keyboard access, target-note semantics, and reuse of existing note flows.
- `notebook-interface`: Add an empty-folder placeholder requirement and actions when selecting an empty folder.

## Impact

- Updates sidebar row interaction, folder placeholder, and menu wiring in `src/app/sidebar.rs`, `src/app.rs`, and `src/app/manage.rs`.
- Refactors note-management requests so rename, move, delete, and new-note actions can target an explicit path or folder section.
- Adds UI-helper tests where practical and updates README usage notes. No core notebook format changes or new dependencies are expected.

## Design Principles

### SOLID: shared note actions, target passed explicitly

```mermaid
flowchart LR
    subgraph Triggers["User triggers"]
        H[Header bar Note Menu]
        C[Sidebar row context menu]
    end
    subgraph Actions["Note action handlers"]
        R[Request Rename for target note]
        M[Request Move for target note]
        D[Request Delete for target note]
    end
    subgraph Existing["Existing flows"]
        G[Unsaved-changes guard]
        Dialogs[HIG action dialogs and undo toast]
        Core[Notebook mutation operations]
    end
    H --> R
    H --> M
    H --> D
    C --> R
    C --> M
    C --> D
    R --> G
    M --> G
    D --> G
    G --> Dialogs
    Dialogs --> Core
```

Both menus depend on the same target-aware action handlers. The sidebar only supplies the context-menu entry point and the target note path; dialogs, validation, guards, and file operations remain owned by the existing management flow.

### DRY: one menu definition and one management path

```mermaid
flowchart TD
    Menu[Shared note action menu model] --> Labels[Rename…, Move…, Delete]
    Labels --> Header[Header bar Note Menu button]
    Labels --> Context[Sidebar context PopoverMenu]
    Header --> Target[Resolve target note path]
    Context --> Target
    Target --> Dispatch[Single request path for Rename, Move, Delete]
    Dispatch --> Guard{Open note modified?}
    Guard -->|yes| Unsaved[Save / Discard / Cancel]
    Guard -->|no| Run[Run existing dialog or undoable delete]
    Unsaved --> Run
```

Action labels, ellipses, order, and dispatch are defined once. The context menu and header menu differ only in how they choose the target note path; both then follow the same unsaved guard and mutation path.

### KISS: local row interaction with existing dialogs

```mermaid
flowchart TB
    Row[Sidebar note row] -->|secondary click or Menu key| Popover[Context PopoverMenu anchored to row]
    Popover --> Choose{Chosen action}
    Choose -->|Rename…| Rename[Existing rename dialog]
    Choose -->|Move…| Move[Existing move dialog]
    Choose -->|Delete| Delete[Existing immediate delete and Undo toast]
    Rename --> Refresh[Refresh sidebar from disk]
    Move --> Refresh
    Delete --> Refresh
```

The context menu is a small GTK popover attached to the sidebar row and reuses existing modal dialogs and toast feedback. No new document operations, background state, or custom management widgets are introduced.
