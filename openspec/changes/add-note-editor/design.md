# Design

## Context

See `proposal.md` for motivation and `specs/note-editor/spec.md` for requirements. This change builds on `build-notebook-shell` (libadwaita HIG shell with navigation sidebar, toast overlay, header bar, and core `notebook` module) and `add-note-format` (`src/note.rs` codec with YAML front matter and atomic save, `src/markdown.rs` strict document model). This change follows the GNOME HIG and uses standard GTK4/libadwaita widgets without adding system libraries.

## Goals / Non-Goals

**Goals:**

- Load selected notes through the codec, show metadata titles, and display malformed notes in a safe error placeholder page.
- Provide a source editor with an accessible preview toggle derived from the current text, constrained to a comfortable reading width.
- Save explicitly through the codec and guard unsaved changes with an HIG alert dialog on note switches and window close.
- Follow HIG accessibility, keyboard, dialog, typography, adaptive, and pointer/touch guidance.

**Non-Goals:**

- Creating, renaming, moving, or deleting notes; link activation; journal; tasks.
- Autosave timers, multiple open tabs, syntax highlighting, or editing YAML metadata directly in the UI.
- File watching for external changes or conflict detection beyond reloading when opening a note.
- WYSIWYG editing or preview interactivity beyond visual rendering.
- Italic UI chrome or hard-coded fonts and sizes.

## Decisions

### State and navigation flow

Extend the shell state to track `selected_note: Option<PathBuf>`, the loaded `Note`, and a pending navigation/close action. Sidebar row activation calls one `open_note(path)` routine:

1. If the editor buffer is modified, show the HIG unsaved-changes alert dialog and defer the switch until Save or Discard succeeds.
2. Read the file through `note::load_note`; on malformed front matter, switch the content stack to a symbolic `AdwStatusPage` error placeholder with a heading and guidance and leave the file untouched.
3. Otherwise store the loaded note, set the editor buffer to its body with modified=false, show the editor page, and update the active sidebar row.

To show metadata titles in the sidebar, sidebar row building enriches each discovered note with a best-effort title from the codec, falling back to the file stem for plain or unreadable notes. Active rows use both selection styling and a non-color cue (emphasized label) plus the accessible selected state, in line with the HIG guidance not to rely on color alone.

### Editor and preview rendering

The content area uses a `GtkStack` with pages for no selection, note error, and note content; the note page contains a nested `GtkStack` for editor and preview. The editor is a `GtkTextView` inside a `GtkScrolledWindow` using libadwaita's standard monospace styling, without hard-coded font families or sizes. Both editor and preview sit inside an `AdwClamp` with a comfortable maximum width so lines do not become uncomfortably long on large windows.

Switching to preview parses the current editor buffer text with the strict Markdown parser and maps the document model into a read-only `GtkTextView` text buffer using relative text-tag scales (never absolute font sizes) for headings, italic/bold emphasis, monospace code spans and blocks, indented blockquotes, list markers and indentation, and styled standard links. Standard libadwaita fonts and system scaling remain in effect so large-text and high-contrast modes work. No Markdown is re-read from disk for preview, so unsaved edits appear immediately. Link destinations are stored on link tags for the later links change; this change does not make them clickable. Front matter is not part of the editor body or preview.

We chose `GtkTextView` with tags over WebKitGTK or Pango markup strings to avoid new system dependencies, avoid escaping issues, and support relative typography.

### Save, unsaved guard, and HIG dialogs

Save (header bar button or `Ctrl+S`) combines the current loaded metadata with the editor buffer body, serializes through `note::save_note_atomic`, updates the loaded note and modified state, and refreshes the sidebar title if needed. The Save button is an icon control with an accessible name and header-capitalized tooltip matching the editor/preview state. On failure, an `AdwAlertDialog` error dialog with a single dismiss button shows the error and the buffer remains modified.

The unsaved guard uses `AdwAlertDialog` following HIG dialog guidance: Cancel appears first, Save is the affirmative action, Discard uses the destructive style and is never the default, Esc cancels, and Return never discards changes. Initial keyboard focus goes to the first expected action. The pending action is either opening a specific note or closing the window; Cancel clears it, Discard clears the buffer modified flag and performs the action, and Save runs the save path first and continues only if it succeeds. Window close uses a close-request handler that stops closing until the dialog resolves. The preview toggle and Save action are header bar icon controls with accessible names and header-capitalized tooltips; the header bar updates controls depending on editor or preview mode and keeps blank draggable space. All actions are available by keyboard and single pointer click, with no hover-only or double-click requirements.

### Typography, copy, and accessibility

Use standard libadwaita typography classes for UI text, avoid hard-coded font styles or sizes, avoid italic or all-caps UI labels, and keep copy short with header capitalization for headings/buttons/tooltips and sentence capitalization for descriptive text and placeholders. Test the editor with keyboard-only navigation, high-contrast mode, large text, and accessible-name inspection. Focus indicators and selected states remain visible without relying on color alone.

### Tests

Core behavior relies on the existing codec/parser unit tests. UI wiring is verified manually in a graphical session with `GSK_RENDERER=cairo cargo run` using valid, plain, and malformed notes, checking preview constructs, wide-window layout, save persistence, each unsaved-guard response and keyboard behavior, and error feedback. No new crates are required.

## Risks / Trade-offs

- [Preview tag rendering may differ slightly from a browser renderer] → Cover the required CommonMark structures with explicit relative tag styling and verify visually; unsupported constructs still show readable text.
- [Async unsaved-changes dialogs can leave stale pending navigation] → Keep one pending action, clear it on Cancel, and only continue after Save succeeds or Discard is chosen.
- [Enriching every sidebar row with YAML titles adds file reads] → Accept for local notebooks in this version; skip failed reads with a file-stem fallback.
- [Large notes render synchronously when toggling preview] → Accept for this version; preview is rebuilt on toggle only.
- [Relative text tags cannot match every browser Markdown layout] → Prioritize readable structure, system font scaling, and high-contrast compatibility over pixel-perfect HTML rendering.
