# Design

## Context

See `proposal.md` for motivation. Today `src/notebook.rs` scans directories into `Section` and `.md` files into `NoteEntry`, and the sidebar mirrors that split with `SidebarEntry::Section` and `SidebarEntry::Note`. Mutations operate on a single `.md` file, link rewriting takes one `old_rel -> new_rel` pair, and the editor only opens files that exist. A directory without a sibling `.md` file is a dead end that displays the Empty Folder placeholder.

The notebook must remain a plain folder of UTF-8 Markdown files with YAML front matter and no manifest. Existing notebooks must continue to open without conversion.

## Goals / Non-Goals

**Goals:**
- Represent every directory and Markdown file as one page tree node keyed by path stem.
- Open directory-backed implicit pages as empty editable drafts and persist their sibling `.md` file lazily on save.
- Keep subpage hierarchies intact and links valid across page rename, move, and delete.
- Keep UI-independent page discovery, path mapping, mutations, and link rewriting unit-tested in the library crate.

**Non-Goals:**
- Renaming the user-facing "Note" vocabulary or the `note` module to "page".
- Changing Markdown parsing, tasks, journal paths, state persistence, or the note file format.
- A file watcher, multi-window editing, external rename detection, or a database/manifest format.
- A new confirmation dialog pattern for deletion; subtree deletion keeps the existing undo-toast pattern with a larger snapshot.

## Decisions

1. **Page tree node and path helper**
   - Replace `Section` / `NoteEntry` with a single `Page` node:
     `Page { name, base_path, has_content_file, subpages }`.
   - `base_path` is the notebook-relative path without `.md` (for example `Projects/Plan`). The content path is `parent/base_name.md` and the subpage folder is `base_path`. Root pages have no parent.
   - Add a single UI-independent helper module/functions for mapping between base paths, content paths (`.md`), and subpage folder paths. Scanner, mutations, links, and sidebar all use it so a page's identity never disagrees across modules.
   - Rationale: DRY and SOLID — one identity rule shared everywhere. Alternative considered: keep `Section` and add matching logic/markers in UI; rejected because every feature would repeat the merge and lifecycle rules.

2. **Scanning and merging**
   - Scan each non-hidden directory once, collecting subdirectories and `.md` files. When a directory `X` and sibling `X.md` (same exact stem) exist in the same parent, emit one `Page` with `has_content_file = true` and the directory's subpages. A directory without `X.md` emits a page with `has_content_file = false`. A standalone `.md` emits a leaf page with `has_content_file = true`.
   - Hidden entries, symlinks, and other files remain ignored. Sort sibling pages with the existing case-insensitive stable comparator at every level. Replace `Notebook::has_notes` with `has_pages`.
   - Rationale: KISS — the filesystem layout stays unchanged and readable by other tools, and scanning naturally treats both input shapes as one node.

3. **Implicit drafts and lazy persistence**
   - Opening a page searches the scanner result by base path. If `has_content_file` is true, load through the existing note codec and show malformed-file errors as today. If false, create an in-memory draft with the directory name as title, empty body, and no persisted file.
   - Extend `note` with draft construction/first-save support: managed `created` and `updated` are assigned on first successful save (or the draft carries no file timestamps until save), and saving writes the sibling `.md` atomically through `save_note`. A failed first save must leave no target file.
   - Track modified state by comparing the editor buffer text to the loaded baseline body instead of latching on the first `changed` signal. Save/Ctrl+S are enabled only while `buffer != baseline`. Navigating away unmodified, choosing Discard/Cancel, or closing unmodified leaves an implicit page without a file.
   - Rationale: Directly implements the "edit mode, not saved unless modified" requirement and reuses the existing Save / Discard / Cancel dialog.

4. **Unified sidebar and page activation**
   - `SidebarEntry` collapses to one page variant carrying the page base path (plus logical `.md` path for active-row matching). Every row uses the same page icon, is activatable, and selecting/activating it opens the page through `request_open_note`-style unsaved guard. Remove the folder placeholder path, `folder-empty` stack page, `show_folder_content`, and `selected_section` special-casing.
   - Subpage creation targets the active page's base folder (`Page/Subpage.md`) or the notebook root when no page is open. `New Folder…` creates a directory-only implicit page and opens its draft.
   - Sidebar context menu becomes one page menu for all rows: `New Note in Folder…`, `Rename…`, `Move…`, `Delete`, using the row's base path. Header Note Menu actions work for the open implicit or content page by storing both the page base and logical path in shell state.
   - Rationale: Removes the last folder/note branch from UI state, following HIG sidebar behavior (every location navigates).

5. **Subtree-aware mutations**
   - Rename and move operate on the page base path. They identify optional content file (`old.md`) and optional page folder (`old/`), validate target collisions on both, reject moves into the page's own base/descendant, and stage both items so a failure restores the original state. Moving into a leaf page without an existing page folder creates the destination folder only on success.
   - Collision checks include both `.md` and directory forms of a page so creating or renaming cannot silently orphan or duplicate a page. Existing implicit pages therefore already count as existing pages.
   - Delete snapshots all regular content file bytes and the complete page folder tree (directories and files) in memory, then removes them. Undo restores the whole subtree only if all target paths are free; symlinks or special files inside a page folder make deletion fail safely rather than being followed.
   - If the open page is the target or a descendant of a renamed/moved page, update the open page's base/logical paths and reload its content from the new path (unsaved changes were already guarded before the action). If it is inside a deleted subtree, close/clear the editor. Remap history entries that refer to moved paths; missing history targets continue to show the existing toast.
   - Rationale: Keeps the page hierarchy invariant under every action. Multi-file snapshots are practical for local notebooks and preserve the existing HIG undo toast without introducing a blocking confirmation dialog.

6. **Link resolution and rewriting over page subtrees**
   - `resolve_link` for a relative `.md` target first accepts an existing regular non-symlink file; otherwise it maps the target to its base path and accepts a real non-symlink page directory. Missing/escaping behavior stays unchanged, and implicit targets open as drafts.
   - Generalize `rewrite_links` from one path pair to a mapping of old page base -> new page base (derived from one page operation and including all descendants). In each referencing note, lexically resolved destinations matching the old page content path or a descendant under the old folder are rewritten to the corresponding new path using the existing formatting-preserving byte-range replacement. Skip only the moved page's own content file, while rewriting subpage links that explicitly referenced an old ancestor slug, and rewrite only pages whose destinations change.
   - Rationale: Existing rewriting machinery is kept, only its matching predicate is generalized; DRY with the page path helper and SOLID by isolating path mapping from Markdown source editing.

## Risks / Trade-offs

- **Non-atomic multi-item rename/move/delete across crashes** -> stage with temporary sibling names and roll back on normal errors; document that power loss mid-operation is not transactionally guaranteed. Keep unit tests for rollback and conflict paths.
- **Undo snapshot for large page subtrees stays in memory only while the toast is active** -> matches existing note undo semantics; drop snapshot on dismissal and show conflict toast if restoration is blocked.
- **Links inside moved subtree or pointing into renamed path** -> rewrite all notes except the moved page's own content file, derive old/new prefix mapping for all descendants, and test nested links, ancestor links from subpages, implicit page targets, and byte preservation.
- **Symlinks or special files inside a page folder** -> never follow symlinks during snapshot/delete; reject deletion safely with toast feedback rather than deleting or copying unknown entries.
- **Stale open editor or history after ancestor rename/move/delete** -> update open page path or clear it based on subtree containment; remap history paths and test ancestor actions while a descendant is open.
- **Existing notebooks may have both `X.md` and `X/` today** -> merging is backward-compatible and removes duplicate sidebar rows; scanning tests cover the merge.
- **Implicit pages created by journal folders become clickable drafts** -> intended consequence of the unified model; they stay unwritten unless edited, so journal behavior and file layout are unchanged.

## Migration Plan

No data migration is required because the on-disk layout is unchanged. Existing scanners are replaced and all callers are updated in one change; existing `.md` notes and folders become pages automatically. Rollback is a code revert; newly saved implicit pages are ordinary `.md` files and remain readable by the previous version as notes.
