# Tasks

## 1. Core filename-derived titles

- [x] 1.1 Replace YAML-title display with `humanizePageStem`, `pageDisplayTitle(basePath)`, and `pageEditableTitle(basePath)` in `src/core/notebook/slug.ts`; update reconcile, search, tasks, page info, location, resources, productivity, and MCP consumers to derive every title from the base path.
- [x] 1.2 Make the note codec ignore managed YAML title, reject malformed YAML, stop writing title in `serializeNote` (removing legacy `title` on save), and keep other unknown metadata preserved; update journal/new-page heading generation to use filename-derived display titles.
- [x] 1.3 Update rename, create, pending materialization, resource/materialization, and productivity flows so title input slugifies to escaped filenames while rename stops updating YAML title and preserves body/metadata; update host service/save-page/properties/presentation DTO titles and MCP update_page title renames.

## 2. Renderer and UI title behavior

- [x] 2.1 Update `src/renderer/src/stores/notebook.ts` so title commits use escaped slugs, missing-link and pending drafts derive paths/titles from filename stems, unnamed placeholders keep an empty editable field, and Ctrl+S/Done/close commits uncommitted title changes before body saves.
- [x] 2.2 Update component/store tests and mocks for filename-derived titles, escaped-slug title commits, legacy title removal, search/tasks/properties/MCP title outputs, and placeholder behavior.

## 3. Documentation, verification, and refactor

- [x] 3.1 Update `docs/note-format.md`, relevant user-guide pages, `CHANGELOG.md`, spec-parity/spec coverage metadata, and OpenSpec main specs after sync to describe the filename-stem source of truth and humanized titles; refresh documentation timestamps and validate links.
- [x] 3.2 Run `scripts/verify/verify.sh`, `openspec validate --all --strict`, and scenario coverage link checks; fix remaining failures and record the new masterplan item OS-75.
- [x] 3.3 Refactor the title derivation/slug/rename helpers and MCP/draft flows for DRY/SOLID/KISS consistency without changing specified behavior; rerun strict verification and archive the change.
