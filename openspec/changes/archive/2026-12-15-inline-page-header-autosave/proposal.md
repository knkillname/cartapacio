# Proposal

## Why

Editing a page currently requires an explicit Save action and an interruptive unsaved-changes dialog, while the page title and metadata are read-only projections that can only be changed through separate dialogs. This conflicts with GNOME HIG principles of doing work automatically and keeping editing inline: the editable page title should be the single visible identity of a page and stay linked to its filename, untitled pages need a predictable placeholder, and metadata such as tags needs a discoverable home.

## What Changes

- Remove the explicit Save button and the Save / Discard / Cancel unsaved-changes guard. Page bodies autosave after a short debounce and flush before navigation, notebook/context switches, and window close; `Ctrl+S` remains a standard shortcut that flushes immediately.
- Show save failures as a persistent page banner with a Retry action instead of a modal error dialog, keeping edits in memory and preventing silent loss on failed flush.
- Replace the read-only page title label with an inline editable single-line title field. Changes commit on Return or focus loss (Esc restores the previous title), renaming the page's `.md` file and same-named folder, updating YAML `title`, rewriting links, and refreshing the sidebar. Rename collisions are reported inline next to the field without changing the existing file.
- Support untitled pages with the display placeholder `Unnamed Page 1`, `Unnamed Page 2`, and so on, using slugified bases such as `unnamed-page-1` allocated per parent folder. Clearing and committing an existing title renames the page to the next available placeholder.
- Make `New Note` create and open the next unnamed page in the target folder immediately and focus the title field, removing the title dialog and its ellipsis from `New Note` and `New Note in Folder…`.
- Add a `Properties` item to the secondary page menu and every sidebar page-row context menu. It opens a small properties dialog for the targeted page (without changing the open editor when invoked from the sidebar) with a tagged `Tags` field and read-only `Created` / `Updated` property rows. Editing tags updates the YAML `tags` list while preserving unknown metadata; arbitrary YAML is not exposed as a raw editor.
- Remove `Rename…` from the open-page secondary menu because the title is now edited inline; keep sidebar page rename for pages that are not open.
- **BREAKING**: Existing notebooks remain readable and writable without migration, but the behavior of saving, untitled naming, title editing, and metadata access changes as described above.

### Design overview

```mermaid
classDiagram
    direction LR
    class PageEditor {
      +editBody()
      +editTitle()
      +flushPendingChanges()
      +showSaveFailureBanner()
    }
    class AutosaveCoordinator {
      +scheduleBodySave()
      +flushNow()
      +failureState
    }
    class PageIdentity {
      +slugifyTitle()
      +nextUnnamedBase(parent)
      +renamePage(base, title)
    }
    class PageProperties {
      +loadTags(note)
      +saveTags(note, tags)
    }
    class NoteCodec {
      +parseNote()
      +serializeNote()
      +loadNote()
    }

    PageEditor --> AutosaveCoordinator : debounces body writes
    PageEditor --> PageIdentity : commits title changes
    PageEditor --> PageProperties : opens properties dialog
    AutosaveCoordinator --> NoteCodec : writes body and timestamps
    PageIdentity --> NoteCodec : updates title metadata
    PageProperties --> NoteCodec : updates tags metadata
```

The design keeps UI coordination in the shell, file identity and safe renaming in one `PageIdentity` code path shared by creation and inline title editing (DRY), autosave scheduling as a separate small coordinator (single responsibility), and metadata editing isolated behind `PageProperties` so the note codec remains the only serializer of YAML (KISS/SOLID). Every caller reuses the same slug, placeholder allocation, path-mapping, and metadata-preservation rules instead of duplicating them in dialogs.

## Capabilities

### New Capabilities
- `page-metadata`: page properties dialog, editable YAML `tags` list with token-style editing, read-only managed timestamps, and preservation of unknown metadata.

### Modified Capabilities
- `note-editor`: replace explicit save and unsaved-changes dialogs with autosave, banner-based save failure feedback, inline editable titles, and updated implicit-page persistence rules.
- `note-management`: immediate creation of unnamed pages, placeholder title/filename allocation, inline title rename for open pages, sidebar rename behavior, and updated note menu/action dialog rules.
- `markdown-notes`: untitled page serialization/fallback rules and first-class `tags` metadata alongside preserved unknown metadata.

## Impact

Affects the GTK shell and management flow (`src/app.rs`, `src/app/manage.rs`, `src/app/sidebar.rs`), the note codec and page mutation library (`src/note.rs`, `src/notebook.rs`), corresponding unit tests, user-facing documentation (`README.md`), and the `note-editor`, `note-management`, `markdown-notes`, and new `page-metadata` specifications. No new dependencies or on-disk migration are required; untitled pages use ordinary Markdown files with managed front matter and optional `tags`.
