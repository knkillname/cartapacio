# Design

## Context

Cartapacio pages are identified by notebook-relative base paths, but the optional YAML `title` currently overrides the filename in sidebar labels, window titles, search, tasks, properties, location suggestions, and MCP responses. Zim-imported pages can therefore show a long document heading while the file is named `Relaciones.md`. Editing a title also writes YAML metadata, preserving two independent title values. The requirement is one source of truth: the filename stem.

## Goals / Non-Goals

**Goals:**
- Derive every displayed title from the filename stem with a deterministic humanization rule.
- Convert title input into an escaped lowercase-hyphen filename slug on create, inline commit, rename dialog, MCP title updates, and pending/missing-link drafts.
- Stop reading or writing managed YAML `title`; remove legacy `title` on save and preserve other metadata.
- Keep existing file names, links, bundles, collisions, timestamps, and recovery behavior safe.

**Non-Goals:**
- No bulk rename of existing notebook files on open; existing filenames stay until the user renames them.
- No migration of docs prose headings; legacy docs front matter remains readable by docs validation but runtime display uses filenames.
- No changes to archive format, save conflict detection, or recovery snapshot binary format.

## Decisions

### One title derivation helper

Add `humanizePageStem()` and `pageDisplayTitle(basePath)` in `src/core/notebook/slug.ts`, plus `pageEditableTitle(basePath)` for the unnamed-placeholder empty field. Humanization:
- `unnamed-page-N` -> `Unnamed Page N`
- `YYYY-MM-DD` -> unchanged (journal dates)
- replace runs of `-` and `_` with spaces, trim, collapse spaces
- uppercase the first Unicode character, preserve remaining characters/case
- examples: `Relaciones` -> `Relaciones`, `Mapa_de_personalidad` -> `Mapa de personalidad`, `preferences-and-plugins` -> `Preferences and plugins`.

All callers (sidebar DTOs, search, tasks, page info, properties, location, productivity, MCP) call `pageDisplayTitle(basePath)` and never read `metadata.title`. `ws.titles` and the search index store only derived titles.

```mermaid
classDiagram
  class SlugModule {
    +humanizePageStem(stem, unnamedLabel) string
    +pageDisplayTitle(basePath, unnamedLabel) string
    +pageEditableTitle(basePath) string
    +slugifyTitle(title) string
  }
  class NoteCodec {
    +parseNote(contents, legacyTitle, created, updated) Note
    +serializeNote(note) string
  }
  class PageConsumers {
    +buildPageDtos()
    +searchDocuments()
    +collectPendingTasks()
    +collectLocationTargets()
    +computePageInformation()
    +mcpReadData()
  }
  PageConsumers --> SlugModule : derive title from basePath
  NoteCodec ..> PageConsumers : metadata only (no title authority)
```

### Title input always slugifies; filename always displays

`savePageOperation` ignores `input.title` for metadata and returns the filename-derived `title`/`displayTitle`. Inline title commit and sidebar Rename call `pages:rename`, which applies `slugifyTitle(newTitle)` to the content file stem and bundle folder without rewriting YAML `title`. Missing-link drafts compute their slugged base client-side with collision checking; pending directory drafts call the same rename operation. `savePage()` commits an uncommitted title draft before saving body-only changes. MCP `update_page` with a title renames to the slug before saving body content.

```mermaid
sequenceDiagram
  actor User
  participant Editor
  participant Store as notebook store
  participant Core as slug/manage
  participant Host as NotebookService
  User->>Editor: Enter title "My First Note!"
  Editor->>Store: commitTitle()
  Store->>Core: slugifyTitle("My First Note!")
  Core-->>Store: "my-first-note"
  Store->>Host: pages:rename { newTitle }
  Host->>Core: renamePage() move file/folder
  Host-->>Store: snapshot + change
  Store->>Core: pageDisplayTitle("my-first-note")
  Core-->>Store: "My first note"
  Store-->>Editor: title field + sidebar show "My first note"
```

### Legacy YAML title becomes ignored metadata removed on save

`Note` and `NoteHeader` no longer expose `title`. `parseNote` ignores `metadata.title` (and does not reject unknown title shapes except invalid YAML itself). `serializeNote` deletes `title` from the serialized YAML document while preserving all other unknown keys. Existing legacy titles are not used for display; once a file is saved, the redundant field is removed. Journal dates remain unchanged by the date special case in `humanizePageStem`.

## Risks / Trade-offs

- [Existing files with non-slug names display sentence-case titles] -> Humanization preserves existing characters/case and only normalizes separators/first letter; renaming still uses escaped lowercase slugs.
- [Removing YAML title might affect external tools reading it] -> The product contract is filename source of truth; legacy metadata is removed on save and docs explain the change.
- [Title input casing can normalize after slug round-trip] -> An escaped filename slug is lowercase-hyphen; displayed title is deterministically derived from that slug and never drifts from the file.
- [Docs notebook headings retain legacy legacy titles] -> Docs validation remains separate from runtime display; runtime ignores `title` and docs files are not bulk-renamed.
