# Proposal

## Why

Cartapacio currently shows only a placeholder GTK4/libadwaita window. Before notes can be read, edited, or managed, the application needs a real notebook shell that can open a local folder, display its folder and note hierarchy, and follow the GNOME Human Interface Guidelines (HIG): designing for people, making the interface simple, reducing user effort, and being considerate. This is the first of four notebook-core changes, followed by note format, editor, and note management, and then the links, journal, and task changes.

## What Changes

- Let the user open an existing folder as a notebook or create/select an empty folder as a new notebook from the standard folder chooser, without creating marker or manifest files. `New Notebook…` rejects folders that already contain Markdown notes.
- Discover non-hidden folders as nested sections at any depth and non-hidden `.md` files as notes, ignoring other files.
- Build the GNOME HIG application shell with a resizable libadwaita main window, header bar, adaptive sidebar navigation pattern, and system light/dark appearance.
- Show the notebook hierarchy in a sidebar index, with placeholder pages for no open notebook (using an illustration) and for a notebook without notes (using a symbolic placeholder).
- Remember the last opened notebook and restore its window size and maximized state on the next launch, using a local user-state file; if the notebook is unavailable, show the empty start page with a brief toast.
- Add a primary menu above the sidebar list with `Open Notebook…`, `New Notebook…`, and `About Cartapacio`, plus the standard `Ctrl+O` shortcut and keyboard-accessible, tooltip-labeled controls.
- Report non-critical notebook open failures with a brief toast while keeping the previous state intact, and support keyboard-only use, high-contrast mode, and large text.
- Update `app-shell` so the main window hosts the notebook interface instead of placeholder content.

Out of scope for this change: reading or writing note bodies, YAML front matter, Markdown preview, creating/renaming/moving/deleting notes, links, journal, and tasks.

## Capabilities

### New Capabilities

- `notebook-workspace`: Opening and validating local notebook folders and discovering their folder and Markdown note hierarchy.
- `notebook-interface`: The GNOME HIG window shell, sidebar notebook index, empty states, accessible notebook actions, and error feedback.

### Modified Capabilities

- `app-shell`: The native main window must host the notebook interface instead of placeholder content.

## Impact

- Replaces the placeholder UI in `src/main.rs` with `src/app.rs`, a notebook workspace module in `src/notebook.rs`, and a user-state module in `src/state.rs`, exposed through a new `src/lib.rs` core library target.
- Adds an illustration asset for the initial empty state.
- Adds unit tests for folder discovery, sorting, new-notebook validation, and user-state persistence. No new crate or system library is required.
- Updates README usage notes for opening/creating notebooks, state restoration, and the affected capability specs.

## Design Principles

### SOLID: UI shell depends on an isolated notebook scanner

```mermaid
flowchart LR
    subgraph UI["UI layer (GTK4 / libadwaita)"]
        W[Application window]
        S[Sidebar index]
    end
    subgraph CORE["Core library"]
        N[Notebook workspace scanner]
    end
    FS[(Notebook folder)]
    W --> S
    S --> N
    N --> FS
```

The workspace scanner owns folder discovery, filtering, and sorting, while the UI owns widgets and navigation. The core library has no GTK or libadwaita dependencies and can be unit tested directly.

### DRY: one scanned snapshot feeds every sidebar and empty-state decision

```mermaid
flowchart TD
    O[Open or choose notebook folder] --> F[Scan folder hierarchy once]
    F --> M[Notebook snapshot]
    M --> I[Sidebar index rows]
    M --> E[Empty-notebook state check]
    M --> T[Window title and status]
```

Both notebook actions use the same folder selection and scan path, and all UI areas derive from the same notebook snapshot.

### KISS: plain folders and native widgets

```mermaid
flowchart TB
    UI[Standard libadwaita widgets] --> STATE[Optional active notebook snapshot]
    STATE --> FILES[Plain folders and .md files]
    STATE --> EMPTY[Derived empty states]
    STATE --> PERSIST[Local user state file]
```

There is no database, manifest file inside the notebook, file watcher, or custom note format yet. The shell uses standard libadwaita widgets, rescans only when a notebook is opened, and keeps UI state in a single local user-state file.
