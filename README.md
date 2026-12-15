# 📓 Cartapacio

Welcome to **Cartapacio** — a calm, local-first notebook for your Markdown notes, built with Rust, GTK4, and libadwaita for Ubuntu 26.04.

Cartapacio treats an ordinary folder on your disk as a notebook. There is no database, no proprietary format, and no manifest file: your notes are plain UTF-8 `.md` files you can read, sync, version, and edit with any other tool. Cartapacio simply gives them a thoughtful GNOME desktop home.

## ✨ Highlights

- **Plain-folder notebooks** — open any folder and browse its Markdown notes in nested sidebar sections.
- **Markdown editor and preview** — edit raw CommonMark with YAML front matter and toggle a rendered preview at any time.
- **Note management** — create, rename, move, and delete notes with undo, inline validation, and unsaved-changes protection.
- **Pending tasks** — see every open `- [ ]` task across the notebook and mark it done from one place.
- **Journal** — jump to today's entry or pick a date; entries are stored as normal notes under `Journal/YYYY/MM/`.
- **Internal links** — follow relative `.md` links in the preview, navigate back and forward, and keep link targets updated when notes are renamed or moved.
- **Native GNOME experience** — libadwaita styling, accessible controls, light/dark and high-contrast support, and host file-chooser integration.

## 🚀 Quick Start

### 📋 Prerequisites

- Ubuntu 26.04 (or a similar GNOME/Linux desktop)
- Rust toolchain
- GTK4 and libadwaita development libraries (for example, `sudo apt install libgtk-4-dev libadwaita-1-dev libglib2.0-dev`)

### ▶️ Run Cartapacio

From the project root:

```bash
cargo run
```

`cargo run` builds the app and opens Cartapacio on your desktop. If the window does not render (for example, without `/dev/dri`), try:

```bash
GSK_RENDERER=cairo cargo run
```

## 📖 Using Cartapacio

### 📚 Notebooks

- Open an existing folder with **Open Notebook…** (`Ctrl+O`) or create a new one with **New Notebook…**. A new notebook must not already contain Markdown notes.
- Non-hidden subfolders appear as nested sidebar sections at any depth; non-hidden `.md` files appear as notes. Hidden entries, symlinks, and other files are ignored.
- Cartapacio remembers the last notebook and restores window size and maximized state. State lives under `$XDG_STATE_HOME/cartapacio/state.conf` (or `$HOME/.local/state/cartapacio/state.conf`), never inside the notebook.
- Selecting an empty folder with no note open shows an **Empty Folder** page with a **New Note…** button that creates the note inside that folder.
- At narrow widths the sidebar collapses and remains reachable from the header bar.

### ✏️ Editing Notes

- Select a note to edit its Markdown source. Use the header bar toggle to preview with strict CommonMark and toggle back to edit.
- Save with the Save button or `Ctrl+S`. Saving is atomic, refreshes the `updated` timestamp, and preserves unknown YAML metadata.
- Switching notes, opening another notebook, or closing with unsaved changes shows a **Save / Discard / Cancel** dialog; Discard is never the default.
- Malformed front matter opens an error placeholder without modifying the file.

### 🗂️ Managing Notes

- Create a note with **New Note…** (`Ctrl+N`). The file name is a lowercase hyphenated slug derived from the title. Use `/` in the title (for example `foo/bar`) to create missing subfolders; the note is created as `foo/bar.md` with title `bar`.
- Create subfolders directly from the main menu with **New Folder…**; the folder is created in the notebook root or inside the selected sidebar section.
- Use the **Note Menu** in the header bar, or right-click a note row in the sidebar (or press the Menu key / `Shift+F10` on a focused note row), to **Rename…**, **Move…**, or **Delete** that note.
- Right-click a folder row (or press the Menu key / `Shift+F10` on a focused folder row) and choose **New Note in Folder…** to create a note inside that folder.
- Delete shows a **Note deleted** toast with **Undo** that restores the exact original file while the toast is active.
- Operations never overwrite another note; validation and collision errors appear inline in the open dialog.

### ✅ Tasks

- Markdown task items use `- [ ]` for pending and `- [x]` or `- [X]` for done. Task-like lines in code blocks are ignored.
- The header bar **Tasks** toggle shows pending tasks from every note with their source title.
- Checking a task updates only the checkbox marker through the normal save path; activating a row opens the source note. Malformed or unreadable notes are skipped and reported with a toast.

### 📅 Journal

- Open **Today's Journal** (`Ctrl+J`) or **Journal for Date…** from the main menu.
- Entries are ordinary notes at `Journal/YYYY/MM/YYYY-MM-DD.md` with managed timestamps. Missing folders are created as needed.
- Journal notes behave like any other note for editing, previewing, renaming, moving, deleting, and undo.

### 🔗 Links

- Standard inline Markdown links such as `[Other](other.md)` open relative `.md` notes in Cartapacio; relative paths must stay inside the notebook.
- `http`, `https`, and `mailto` links open with the system default handler.
- Internal navigation records history with **Back** and **Forward** (`Alt+←` / `Alt+→`).
- Renaming or moving a note rewrites relative `.md` destinations in other notes while preserving unrelated bytes.

## 📝 Note Format

Each note is a UTF-8 `.md` file with optional YAML front matter:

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

- Managed fields are `title`, `created`, and `updated` (RFC 3339). `created` is kept and `updated` is refreshed on save.
- Unknown YAML keys and values are preserved; comments and scalar formatting may be reserialized.
- A plain `.md` file without front matter loads with its file stem as the title and is rewritten with managed front matter only when saved.
- Malformed YAML or invalid managed fields produce an error and never overwrite the file.
- Markdown follows strict CommonMark. CamelCase words and bare URLs remain plain text.

## 🛠️ Development

The repository includes an Ubuntu 26.04 dev container with Rust, the GTK4/libadwaita dependencies, OpenCode, OpenSpec, and access to the host desktop session. Open it with VS Code Dev Containers or the `@devcontainers/cli` CLI.

UI-independent logic lives in `src/lib.rs` modules with unit tests; GTK UI code lives in `src/app.rs` and `src/app/`. Code style is enforced by `rustfmt.toml` and strict Clippy lints in `Cargo.toml`. All repository content—code, docs, configs, and OpenSpec artifacts—is written in English.

Run the full verification suite from the project root before submitting a change:

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build
RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items
openspec validate --all --strict
```

All commands must exit with status code 0.

### 📚 API Documentation

Cartapacio documents its Rust code with rustdoc comments in the source files. Build private-item API documentation and open it in a browser with:

```bash
cargo doc --no-deps --document-private-items --open
```

Run the warning-free documentation check—catching broken intra-doc links and rustdoc warnings—as part of verification:

```bash
RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items
```

Documentation examples in core modules run as doctests through `cargo test` (or `cargo test --doc` to run only doctests).

## 🤝 Collaborating

Contributions are welcome! To keep changes smooth and reviewable:

1. **Start with an issue or discussion** for bugs, ideas, and larger changes so the approach can be agreed on first.
2. **Use OpenSpec** for new features or behavior changes. Proposals live under `openspec/changes/` and include Mermaid diagrams showing SOLID/DRY/KISS design, spec deltas, and a task list ending with a refactoring task verified by the strict checks.
3. **Keep UI changes consistent** with the GNOME Human Interface Guidelines and existing libadwaita patterns, including keyboard access, focus order, labels, and light/dark and high-contrast support.
4. **Add tests** for UI-independent logic and run the full verification suite above.
5. **Write clear commits and pull requests** explaining what changed and why, with screenshots for visible UI changes when possible.

By participating, you agree to be respectful and constructive; harassment or exclusionary behavior is not tolerated.

## 📄 License

Cartapacio is free and open-source software released under the [MIT License](LICENSE).

Copyright © 2026 Cartapacio Contributors.
