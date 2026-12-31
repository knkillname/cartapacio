# Proposal

## Why

A page currently has two competing title sources: its filename/base path stem and the optional YAML `title` metadata. Imported or externally edited files can carry a `title` unrelated to the filename (`Relaciones.md` showing a long report title), so the sidebar, window title, search, tasks, and properties can disagree with the actual file name. The product should have one source of truth for page titles: the filename stem.

## What Changes

- Make the filename stem the single source of truth for every page's display title. Derive the visible title by humanizing the stem: replace runs of hyphens/underscores with spaces, trim, capitalize the first character, keep the remaining case, and preserve ISO journal dates and `unnamed-page-N` placeholders.
- Stop reading the YAML `title` field for page display, search, tasks, properties, location suggestions, or MCP output. Stop writing or managing `title` metadata; preserve unknown metadata except for removing the legacy `title` key on save so files converge to the filename-only model.
- When the user defines or edits a title in the inline title field, sidebar Rename dialog, page creation, MCP create/update, or productivity creation, slugify it into the escaped filename as today; after rename, the displayed title comes from the new filename stem.
- Keep page creation headings tied to the derived display title from the filename stem, keep journal dates intact, and keep existing link rewrites, collision checks, bundle moves, and recovery behavior.
- Update the note/editor/management/journal/MCP specs, tests, documentation, and changelog for the filename-source model, including migration of the local Zim-imported page naming explanation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-management`: derive display titles from filename stems, slug titles into escaped filenames on create/rename, and stop updating YAML `title` on rename.
- `note-editor`: inline title edits rename to the slugged filename, display titles come from humanized filename stems, and loaded/created saves no longer depend on YAML `title`.
- `markdown-notes`: remove `title` from managed front matter, preserve unknown metadata, and derive new-page body headings from the filename display title.
- `journal`: journal titles remain date stems with no independent YAML `title` metadata.
- `mcp-server`: page CRUD and display titles follow filename-derived titles; updating a page title renames the page to its slug.

## Impact

- Core: `src/core/notebook/slug.ts`, `manage.ts`, `journal.ts`, `page-info.ts`, `location.ts`, `reconcile.ts`, `resources.ts`, `src/core/document/note.ts`, search, tasks, productivity, links/rewrite, MCP runtime.
- Host/IPC: notebook service, save-page, presentation, properties, journal/initial-page/trash labels; DTO title fields now carry derived display titles.
- Renderer: title field, placeholder, rename/missing-link/pending draft flows, recovery snapshots, document title; sidebar/search/tasks/properties/MCP all receive derived titles.
- Tests/docs: unit-core, electron, component, MCP, docs validation, spec parity/coverage, and user/developer documentation.
