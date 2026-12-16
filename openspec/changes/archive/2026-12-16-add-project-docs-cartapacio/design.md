# Design

## Context

`README.md` is currently the only long-form project documentation and contains installation, usage, note-format, development, verification, capability/plugin authoring, and collaboration guidance. The repository already defines the Cartapacio notebook model: a folder whose `.md` files and same-named subfolders form a page tree, with YAML metadata and relative `.md` links. OpenSpec drives behavior changes through `openspec/config.yaml`, and its task rule currently only requires a final refactoring task.

## Goals / Non-Goals

**Goals:**

- Make `docs/` a real, self-contained Cartapacio notebook that the desktop app can open and browse.
- Move detailed documentation out of `README.md` while keeping `README.md` as a concise landing page.
- Enforce documentation updates as a final task in every future OpenSpec change.
- Validate the documentation notebook automatically with the existing core library checks.

**Non-Goals:**

- No documentation website, static-site generator, or new third-party dependency.
- No changes to application runtime behavior, note format, preferences, or packaging.
- No migration of rustdoc comments or OpenSpec specs into `docs/`.

## Decisions

### 1. Use `docs/` with the native folder-note page layout

Each top-level page uses `name.md` with optional same-named `name/` folders for subpages, matching the notebook layout in `src/notebook.rs`. Pages live in stable kebab-case files with YAML `title`, `created`, `updated`, and section `tags`, and start with an H1 matching the title.

Alternative considered: a flat documentation folder. Rejected because section subpages are a natural Cartapacio structure and demonstrate the app's own page tree.

### 2. Split documentation by reader task and keep README as a landing page

`docs/home.md` is the landing page; `installation.md`, `user-guide.md` with feature subpages, `note-format.md`, `development.md` with contributor subpages, and `collaborating.md` own the detail. Feature subpages include live examples—rendered LaTeX formulas, a real Mermaid fence, task-list checkboxes, and cues for the Table of Contents and Page Information capabilities—so the notebook demonstrates its optional features when opened in Cartapacio. `README.md` retains the overview, one-line install command, and links to the notebook, changelog, and license. Links inside the notebook are relative `.md` paths so both GitHub and Cartapacio resolve them within `docs/`.

Alternative considered: leave everything in README and duplicate it in `docs/`. Rejected to avoid two divergent sources of truth (DRY).

### 3. Enforce per-change documentation updates in OpenSpec configuration

`openspec/config.yaml` gains a `rules.tasks` entry and apply guidance requiring every change task list to end with a documentation cartapacio update task before the refactoring task, updating affected pages and `updated` timestamps or explicitly recording no documentation impact. `AGENTS.md` mirrors the rule for contributors and agents.

Alternative considered: rely on reviewer memory. Rejected because the task list is the tracked contract for each change.

### 4. Validate the notebook with existing core APIs

An integration test uses `scan_notebook`, `load_note`, `parse_markdown`, and `resolve_link` to verify the folder is a notebook, pages have managed metadata and matching leading H1s, and internal links resolve inside `docs/`. This reuses core behavior rather than duplicating a Markdown parser or link checker.

Alternative considered: a shell script or manual checklist. Rejected because `cargo test` already runs in the strict verification gate.

```mermaid
classDiagram
    direction LR
    class DocumentationNotebook {
        +docs/
        +home.md
        +section.md + section/
    }
    class ReadmeEntry {
        +overview()
        +installCommand()
        +linksToDocs()
    }
    class DocsValidationTest {
        +scansNotebook()
        +validatesMetadataAndHeadings()
        +resolvesInternalLinks()
    }
    class OpenSpecRule {
        +requireFinalDocsTask()
        +updatePagesOrRecordNoImpact()
    }
    class CoreLibrary {
        +scan_notebook()
        +load_note()
        +parse_markdown()
        +resolve_link()
    }
    ReadmeEntry --> DocumentationNotebook
    DocsValidationTest --> DocumentationNotebook
    DocsValidationTest --> CoreLibrary
    OpenSpecRule --> DocumentationNotebook
```

```mermaid
flowchart TD
    Change["OpenSpec change"] --> Build["Implement and verify behavior"]
    Build --> DocsTask{"Final docs task before refactor"}
    DocsTask -->|"user-facing, install, format, workflow changed"| Update["Update relevant docs pages\nrefresh updated timestamps\nverify links"]
    DocsTask -->|"no docs impact"| Record["Record no documentation update needed"]
    Update --> Test["cargo test docs validation"]
    Record --> Test
    Test --> Refactor["Final refactoring task + strict checks"]
```

Separating the notebook content (`docs/`), the entry point (`README.md`), validation (`tests/docs_cartapacio.rs`), and workflow enforcement (`openspec/config.yaml`) gives each a single responsibility. Validation reuses the real notebook/note/link APIs instead of duplicating logic, and keeping README short avoids duplicate documentation.

## Risks / Trade-offs

- [Broken internal links after renaming a docs page] → The documentation validation test fails on missing or escaping `.md` targets, and the per-change docs task requires checking links.
- [README and docs drift apart] → Keep README limited to landing content and enforce documentation updates as a final OpenSpec task.
- [Contributors skip the new task rule] → Put the rule in both `openspec/config.yaml` and `AGENTS.md`, and document it in the OpenSpec workflow page.

## Migration Plan

Create the `docs/` pages, trim `README.md`, add the validation test and workflow rules, then run the strict verification suite. Rollback is a normal revert of the documentation and configuration files; no runtime data or note-format migration is involved.
