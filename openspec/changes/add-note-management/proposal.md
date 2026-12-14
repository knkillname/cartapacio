# Proposal

## Why

After the shell, note format, and editor exist, users can open and edit existing notes but still cannot create new ones or rename, move, and delete them. This fourth and final notebook-core change adds those file operations and their GNOME HIG dialogs, completing the usable notebook core before links, journal, and tasks are added. It applies the HIG principles of reducing user effort and being considerate: destructive deletion offers undo through a toast instead of interrupting with a confirmation dialog, and action dialogs keep validation errors inline instead of stacking dialogs.

## What Changes

- Create a new note in the notebook root or in a selected section with a title, writing a `.md` file with managed YAML front matter and opening it in the editor.
- Derive note filenames from titles as safe slugs and reject collisions instead of overwriting existing files.
- Rename a note in place, updating its file name and YAML `title` while preserving its body and other metadata fields.
- Move a note to another notebook folder while preserving its content and metadata, rejecting destination collisions.
- Delete a note immediately and show a toast with an Undo action that restores the file unchanged if activated before the toast disappears.
- Expose New Note (`Ctrl+N`) at the leading edge of the header bar, and Rename…, Move…, and Delete in a note secondary menu with accessible labels, header-capitalized tooltips, HIG action dialogs, inline validation errors, toast feedback, sidebar refresh, and reuse of the unsaved-changes guard.
- Leave link rewriting on rename or move to the later `add-markdown-links` change through returned old/new paths.

## Capabilities

### New Capabilities

- `note-management`: Creating, renaming, moving, and deleting notes within a notebook with slug file names, collision rejection, inline validation, undoable deletion, and file-safe behavior.

### Modified Capabilities

None.

## Impact

- Extends `src/notebook.rs` with note mutation and deletion-restore operations using the note codec and atomic save path.
- Adds management actions, HIG action dialogs, secondary note menu, inline validation, undo toast wiring, and sidebar/editor synchronization in the application UI.
- Adds unit tests for note mutations and restore behavior plus README usage notes. No new crate or system library is expected.

## Design Principles

### SOLID: management service owns file mutations

```mermaid
flowchart LR
    subgraph UI["UI layer"]
        A[Note action dialogs and undo toast]
    end
    subgraph CORE["Core library"]
        S[Note management operations]
        C[Note codec]
        P[Path and slug rules]
    end
    FS[(Notebook files)]
    A --> S
    S --> P
    S --> C
    C --> FS
    P --> FS
```

The management operations own slugging, collision checks, path containment, and file changes. The UI only gathers titles or destinations, shows HIG dialogs and undo toasts, and refreshes views from returned paths.

### DRY: one slug, path-safety, and collision path for every mutation

```mermaid
flowchart TD
    T[Title or destination] --> V[Validate within notebook root]
    V --> G[Derive slug or target path]
    G --> X{Target exists?}
    X -->|yes| E[Inline validation error]
    X -->|no| W[Apply create, rename, move, or delete]
    W --> R[Return old and new paths plus undo data]
    R --> U[Refresh sidebar and editor, show toast if needed]
```

Create, rename, and move share the same validation, slugging, and collision rules, and every mutation returns its path change so the UI and later link rewriting react consistently. Delete returns the original bytes and path so the undo toast can restore the exact file.

### KISS: direct operations inside the notebook folder

```mermaid
flowchart TB
    NOTE[Note file in notebook folder] --> OP[Create, rename, move, or delete]
    OP --> DISK[Direct filesystem operation]
    DELETE[Delete action] --> TOAST[Undo toast keeps bytes in memory]
    TOAST --> RESTORE[Restore file if Undo activated]
    DISK --> REFRESH[Rebuild sidebar from scan]
```

Mutations are ordinary filesystem operations inside the notebook root, with no trash database or background queue. Rebuilding the sidebar from a fresh scan keeps the displayed notebook faithful to disk, and undo holds only the recently deleted note while its toast is active.
