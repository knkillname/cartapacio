# Design

## Context

This change builds on `build-notebook-shell`, `add-note-format`, `add-note-editor`, and `add-note-management`: it assumes the HIG libadwaita shell with `AdwNavigationSplitView` and window-level `AdwToastOverlay`, the note codec, strict Markdown document model, preview `GtkTextView`, notebook workspace, and atomic note save path exist. Motivation and scope are in `proposal.md`; observable behavior is in `specs/markdown-links/spec.md`. This change follows the GNOME HIG; note file names are slugs without spaces, and Markdown parsing uses `pulldown-cmark` in strict CommonMark mode.

## Goals / Non-Goals

**Goals:**

- Resolve and activate strict inline Markdown links with HIG pointer, keyboard, tooltip, and visual guidance without adding GTK dependencies to the core layer.
- Provide standard browsing history controls with Back and Forward in the header bar and standard `Alt+←`/`Alt+→` shortcuts.
- Rewrite relative note link destinations after rename or move while preserving all unrelated bytes.
- Reuse the existing note loading, unsaved-changes guard, toast overlay, and atomic save paths.

**Non-Goals:**

- Fragment-only links, heading anchors, query strings, or link previews.
- Rewriting reference-style link definitions or autolink syntax on rename/move.
- Opening `file:`, custom URI schemes, or arbitrary external applications.
- Updating links inside the renamed or moved note itself, to preserve the core notebook contract that its body and metadata stay unchanged.
- Browser-like sessions or persistent history across app restarts.

## Decisions

### Link model and classification

Extend the Markdown document model from `src/markdown.rs` so link spans carry their destination string and byte range in the body. `src/links.rs` exposes a `LinkTarget` classification for a destination relative to the current note's relative path:

- Relative path ending in `.md` with no scheme or fragment → internal note target resolved lexically from the current note's folder.
- `http`, `https`, or `mailto` scheme → external target.
- Anything else → unsupported target, reported when activated.

Path normalization uses `std::path::Component` processing instead of filesystem canonicalization so missing targets are still classified cleanly; resolution rejects absolute paths, parent traversal beyond the notebook root, and targets that are not regular files. POSIX `/` separators are used in link destinations.

### Accessible preview link interaction

The preview renderer stores each link destination on its text tag. Links use an underline tag plus system link styling so they stay recognizable in high-contrast mode without relying on color alone.

- **Pointer:** a click gesture on the preview `GtkTextView` maps a single click to a buffer location, finds the link tag there, and activates the destination; hovering over a link changes the pointer cursor. Double-clicks and hover-only revelations are not required.
- **Keyboard:** when the preview has focus, moving the text cursor onto a link and pressing Return activates that link. This keeps every link action reachable by keyboard without a pointer.
- **Tooltip:** querying the tooltip at a buffer position returns the full destination for the link under the pointer, following the HIG example of useful link URL tooltips.
- **Feedback:** internal navigation reuses the existing note-opening workflow including the unsaved-changes guard; external targets use `gtk::UriLauncher`; missing, escaping, unsupported, or launcher-failure errors use short toast messages in the shell's `AdwToastOverlay` rather than disruptive modal dialogs.

We chose `GtkTextView` tag handling over embedding link widgets so links can flow naturally inside Markdown paragraphs and lists.

### Browsing history and header bar controls

Following an internal link records the previous note path in the editor state's navigation history (a bounded stack with a current index) and clears forward entries. Opening a note from other normal note-opening actions also records history unless the action is Back or Forward. Activating Back or Forward reopens the note through the same offline path, updates the active sidebar row, and respects unsaved changes.

When history is available, show Back and Forward icon buttons at the leading position of the header bar (top-left in left-to-right locales) per the HIG browsing pattern, using standard symbolic icons, accessible names and header-capitalized tooltips `Back` and `Forward`, and the standard shortcuts `Alt+←` and `Alt+→`. Buttons become insensitive when no entry is available in that direction. If a history target was deleted or moved, reopening fails with a short toast and leaves the current note unchanged.

### Rewriting links on rename or move

After the notebook workspace successfully renames or moves a file, it calls `rewrite_links(root, old_rel_path, new_rel_path)` in `src/links.rs` for every note except the renamed/moved note. For each note body:

1. Parse inline links with `pulldown-cmark` offset events to obtain link source ranges.
2. Locate the destination substring inside each raw link slice, handling both bare destinations and angle-bracket destinations plus optional titles.
3. Resolve the destination relative to that note's folder and compare it to `old_rel_path`.
4. If it matches, compute the new relative path from that note's folder to `new_rel_path` with a small lexical relative-path helper and replace only the destination bytes.
5. Apply replacements from the end of the file backward and save through the normal note save path, which preserves unknown front matter fields and refreshes the referencing note's `updated` timestamp.

Reference-style definitions and autolinks are not rewritten in this change; they still navigate when activated. Rewriting each referencing note is atomic per file. A failed write reports a toast error naming the note and leaves that note unchanged; other successful rewrites remain applied. Rename/move/save operations and dialogs otherwise follow the HIG patterns established in earlier changes.

### Dependencies and tests

No new crates or system libraries are expected; the implementation reuses `pulldown-cmark` and existing path helpers. Unit tests in `src/links.rs` cover classification, relative path resolution, escaping and missing targets, destination span replacement with titles, multiple links in one note, unaffected content, and history push/back/forward behavior. Notebook workspace tests verify rename and move integration on temporary folders. Manual HIG checks cover single-click and Return activation, tooltip destinations, underline in high-contrast mode, keyboard-only history shortcuts, and toasts.

## Risks / Trade-offs

- [Inline link destination scanning can mis-handle exotic CommonMark escaping] → Parse link ranges with `pulldown-cmark`, support bare and angle-bracket destinations with optional titles, and leave links unchanged when destination boundaries cannot be identified safely.
- [Rewriting other notes may partially succeed across multiple files] → Treat each note atomically, report the failing note, and keep already written notes updated; tests cover failure reporting.
- [Renaming or moving a note does not update links inside that same note] → Document the limitation; the core contract keeps the renamed or moved note's body unchanged.
- [History may point to notes deleted or moved by later actions] → Re-check the target through the normal open flow and show a short toast if it no longer opens.
- [Keyboard cursor activation of links may be less discoverable] → Keep links underlined, provide destination tooltips, and document Return activation in README.
