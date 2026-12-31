# Design

## Context

`renamePage()` and MCP pending materialization slugify title input to lowercase hyphen filenames. On case-insensitive filesystems (macOS/Windows), renaming `Pending` to `pending` collides with the same directory entry and fails. The safer cross-platform rule is to treat a slug that differs only in case from the current base as no rename, preserving existing filename casing while still applying normalized slugs for real title changes.

## Goals / Non-Goals

**Goals:**
- Avoid case-only rename operations on every filesystem.
- Keep MCP materialization and core rename consistent for case-only title input.
- Fix coverage manifest evidence title drift.

**Non-Goals:**
- No forced lowercase normalization of existing imported filenames on open or save.
- No changes to slug generation, link rewriting, or collision rules for distinct names.

## Decisions

`renamePage()` returns `{ oldBase: base, newBase: base }` when `slugifyTitle(newTitle).toLowerCase()` equals `base`'s leaf casing-insensitively. MCP `update_page` uses the same case-insensitive comparison before deciding whether to rename or materialize a pending page.

```mermaid
flowchart TD
  A[Title commit or MCP update] --> B[slugifyTitle(title)]
  B --> C{new base equals current base<br/>or only case differs?}
  C -->|yes| D[Keep existing base/filename casing]
  C -->|no| E[Check collisions]
  E --> F[Rename file and folder to escaped slug]
```

```mermaid
classDiagram
  class RenamePage {
    +renamePage(storage, base, newTitle, now) PageChange
  }
  class McpUpdatePage {
    +updatePage(workspaceId, input)
  }
  RenamePage ..> SlugifyTitle : uses
  McpUpdatePage ..> RenamePage : delegates content renames
  McpUpdatePage ..> SlugifyTitle : computes pending target
```
