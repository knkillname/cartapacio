# Cartapacio

Desktop application for Ubuntu 26.04 written in Rust with GTK4 and libadwaita.

## Development environment

The project is developed inside a devcontainer based on Ubuntu 26.04 that includes Rust, the GTK4/libadwaita build dependencies, OpenCode, OpenSpec, and access to the host Wayland graphical session.

### Host requirements

- Linux with a GNOME Wayland session (`WAYLAND_DISPLAY` set).
- User with UID 1000 (the container's `vscode` user also uses UID 1000).
- Docker and, optionally, VS Code with the Dev Containers extension or the `@devcontainers/cli` CLI.
- Host `XDG_RUNTIME_DIR` (usually `/run/user/1000`) containing the Wayland socket and the D-Bus session bus.

The container bind-mounts the entire `${XDG_RUNTIME_DIR}` at `/run/user/1000`, giving it access to the host user's Wayland session and D-Bus session bus. To allow D-Bus calls when AppArmor is enabled, the container starts with `--security-opt apparmor=unconfined`. This is intended for trusted local development; do not use it with untrusted code.

### Rebuild the container

In VS Code, run `Dev Containers: Rebuild Container`. From a terminal:

```bash
npx --yes @devcontainers/cli up --workspace-folder . --remove-existing-container
```

### Check Wayland and D-Bus

```bash
npx --yes @devcontainers/cli exec --workspace-folder . sh -c 'test -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" && echo "wayland_socket_ok"; test -S /run/user/1000/bus && echo "dbus_socket_ok"'
```

It must print `wayland_socket_ok` and `dbus_socket_ok`.

## Build and run

Inside the container, from the project root:

```bash
cargo build
cargo run
```

`cargo run` opens the application's GTK4/libadwaita window on the host desktop.

## Using Cartapacio

Cartapacio treats a plain local folder as a notebook. There is no database or manifest file inside the notebook.

- Use **Open Notebook…** in the main menu (above the sidebar) or the header bar button, or press `Ctrl+O`, to open an existing folder.
- Use **New Notebook…** in the main menu or the no-notebook page to create a folder in the folder chooser or select an empty folder. A folder that already contains Markdown notes is rejected for a new notebook.
- Non-hidden subfolders appear as nested sidebar sections at any depth. Non-hidden `.md` files appear as notes; hidden entries, symlinks, and other files are ignored.
- The main menu also contains **About Cartapacio**.
- Cartapacio remembers the last opened notebook and restores its window size and maximized state on the next launch. State is stored under `$XDG_STATE_HOME/cartapacio/state.conf` (or `$HOME/.local/state/cartapacio/state.conf`), never inside the notebook folder. If the last notebook is unavailable, the start page opens with a brief toast.
- At narrow window widths the sidebar collapses and remains reachable from the header bar.

## Editing notes

- Select a note in the sidebar to open its Markdown body in the source editor. The sidebar and note area show the YAML `title` when present, or the file stem for plain Markdown notes.
- Use the header bar preview toggle (tooltip **Preview Markdown**) to render the current editor content with strict CommonMark and the toggle back (**Edit Markdown**) to return to the unchanged source. Preview omits front matter and keeps CamelCase words and bare URLs as plain text.
- Save changes with the header bar Save button or `Ctrl+S`. Saving preserves unknown YAML metadata and refreshes the `updated` timestamp. If saving fails, an error dialog appears and the editor buffer stays intact.
- Switching notes, opening another notebook, or closing the window with unsaved changes shows a Save / Discard / Cancel dialog. Cancel and `Esc` keep editing, Save (or `Return`) saves before continuing, and Discard is destructive and never the default.
- A note with malformed front matter opens an error placeholder identifying the note without modifying its file.
- Editor and preview content stay within a readable maximum width in wide windows, use relative heading scales, and follow system light/dark, high-contrast, and large-text settings.

## Managing notes

- Use the leading header bar **New Note…** action or `Ctrl+N` to create a note. Enter a title; the file name is a lowercase hyphenated slug such as `my-first-note.md` (falling back to `note.md` when the title has no usable characters). The note opens in the editor when created. New notes are created in the selected sidebar folder, or in the notebook root when no folder is selected.
- When a note is open, the trailing **Note Menu** button contains **Rename…**, **Move…**, and **Delete**.
- **Rename…** changes the file name and YAML `title` while keeping the body and other metadata. **Move…** lists the notebook root and folders in a boxed list and moves the file without changing its bytes. Both actions keep validation and filename-collision errors inline in the open dialog and never overwrite another note.
- Action dialogs put **Cancel** before the affirmative button, focus the first control, close with `Esc`, and confirm with `Return`. Unsaved changes trigger the Save / Discard / Cancel guard before creating, renaming, moving, or deleting.
- **Delete** removes the note immediately without a confirmation dialog and shows a **Note deleted** toast with an **Undo** action. Undo restores the exact original file while the toast is active. If another file now occupies the original path, a brief toast reports the conflict and the note stays deleted. The undo snapshot is lost when the app exits or the toast closes.
- If an operation fails, short toast feedback appears and the sidebar refreshes to match disk.

## Tasks

- Markdown task list items use `- [ ]` for pending and `- [x]` or `- [X]` for done, for example `- [ ] Buy milk`. Task text is the trimmed content after the marker on the same line; continuation lines are not included.
- Task-like lines inside fenced or indented code blocks are ignored. Other list items and plain text are not tasks.
- The header bar **Tasks** toggle shows every pending task from all notes in the notebook, with the task text and its source note title. The empty view shows the symbolic **No Pending Tasks** placeholder.
- Each task checkbox has an accessible label such as `Mark "Buy milk" as done`. Checking it replaces only the `[ ]` marker with `[x]` through the normal note save path, preserving other content and metadata and refreshing `updated`; the task disappears from the pending list. If saving fails, a short toast appears and the task stays pending.
- Activating a task row outside its checkbox opens the source note and selects it in the sidebar. Switching to the Tasks view while the open note has unsaved changes uses the Save / Discard / Cancel guard.
- Malformed or unreadable notes are skipped when collecting tasks and reported with a short toast.
- The editor keeps raw Markdown checkbox syntax. Preview renders pending and done task items with distinct `☐` and `☑` shapes, not color alone. The Tasks view refreshes from disk when opened again after edits, new notes, deletes, renames, or moves; unchecking completed tasks from the Tasks view is not supported.

## Journal

- The main menu above the sidebar contains **Today's Journal** (`Ctrl+J`) and **Journal for Date…**.
- Journal entries are ordinary Markdown notes stored at `Journal/YYYY/MM/YYYY-MM-DD.md`, with the date `YYYY-MM-DD` as the YAML title and managed `created`/`updated` timestamps. Missing `Journal`, year, and month folders are created as needed.
- Activating **Today's Journal** uses the local date at the moment the action runs. It opens the existing note unchanged or creates it if missing.
- **Journal for Date…** opens a modal action dialog with a calendar for the date, **Cancel** before **Open**, initial focus on the calendar, `Esc` to cancel, and `Return` to open the selected date. Arrow keys navigate the calendar.
- Journal notes appear and behave as normal nested notes under `Journal`, year, and month sections, including editor, preview, save, rename, move, delete, and undo.
- If the journal path is blocked or the note cannot be created or read, a short toast reports the failure, no partial note file or newly created empty folders remain, and the current note stays open. Renaming or moving a journal note away from its canonical path means reopening that date creates a new note there.

## Links

- Standard inline Markdown links such as `[Other](other.md)` open relative `.md` notes in Cartapacio when activated in the preview. Relative paths resolve from the current note's folder and must stay inside the notebook.
- `http`, `https`, and `mailto` links open with the system default handler. Missing, escaping, unsupported, or failed link activations show a short toast and keep the current note open.
- CamelCase words such as `SomePageName` and bare URLs outside Markdown link syntax stay plain text.
- In preview, single-click a link or move the text cursor onto it and press `Return`. Links are always underlined and show their destination in a tooltip; hovering over a link shows the pointer cursor.
- Internal navigation records history and shows leading header bar **Back** and **Forward** buttons with `Alt+←` and `Alt+→`. Unsaved changes use the same Save / Discard / Cancel guard. Missing history targets show a toast and leave the current note unchanged.
- Renaming or moving a note rewrites relative `.md` destinations in inline Markdown links of other notes, preserving labels, optional titles, surrounding Markdown, and unrelated bytes. External, broken, and unrelated links stay untouched. The renamed or moved note's own body is not rewritten. Fragment-only links, query strings, reference-style definitions, and autolinks are not rewritten.

## Note format

Each note is a UTF-8 `.md` file. Cartapacio writes a YAML front matter block first, delimited by `---` lines, followed by the Markdown body:

```markdown
---
title: Welcome
created: 2026-12-14T10:00:00+00:00
updated: 2026-12-14T10:00:00+00:00
tags:
  - ideas
---

# Welcome

Body text.
```

- Managed fields are `title`, `created`, and `updated` using RFC 3339 timestamps. `created` is kept on later saves and `updated` is refreshed on every save.
- Unknown YAML keys and values, including nested mappings and lists, are preserved when the note is saved. YAML comments and scalar formatting may be reserialized.
- A `.md` file without front matter loads with its file stem as the title and filesystem timestamps; it is not rewritten until it is saved, and saving adds the managed front matter.
- Malformed YAML front matter or invalid managed fields produce an error and never overwrite the file.
- Saves are atomic: the note is written to a temporary file in the same folder and then renamed over the original.
- Markdown uses strict CommonMark: headings, paragraphs, lists, emphasis, strong text, code spans, fenced and indented code blocks, blockquotes, thematic breaks, and standard Markdown links are parsed. CamelCase words and bare URLs are kept as plain text.

### Strict checks

Formatting and lint configuration is versioned in `rustfmt.toml` and `Cargo.toml`. Inside the container, from the project root:

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build
openspec validate --all --strict
```

All commands must exit with status code 0.
