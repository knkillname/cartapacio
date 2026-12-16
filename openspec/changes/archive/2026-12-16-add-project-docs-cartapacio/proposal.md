# Proposal

## Why

Cartapacio's detailed documentation currently lives in one long `README.md` that mixes installation, user guidance, note format, development workflow, and contributor instructions. It cannot be opened and browsed as the kind of Markdown notebook Cartapacio is designed for, and nothing in the OpenSpec workflow requires future changes to keep project documentation in sync with implementation.

## What Changes

- Create `docs/` as a real Cartapacio notebook: pages use YAML front matter with managed timestamps and section tags, begin with a matching level-one heading, and link to each other with relative `.md` destinations that resolve inside the notebook.
- Organize the documentation into a home page, installation guide, user guide with feature subpages, note format page, development guide with contributor subpages, and collaborating page, moving detailed content out of `README.md`.
- Make feature pages self-demonstrating: include inline and display LaTeX formulas, a fenced Mermaid diagram, Markdown task items, and usage cues for the Table of Contents and Page Information capabilities so the docs notebook shows the optional features in action.
- Keep `README.md` as a concise repository landing page with the project overview, the one-line install command, links to the documentation cartapacio and key pages, and links to `CHANGELOG.md` and `LICENSE`.
- Add an integration test under `tests/` that opens `docs/` through the real notebook scanner, loads every documentation page, checks its metadata and leading heading, and verifies every internal `.md` link resolves.
- Update `openspec/config.yaml`, `AGENTS.md`, and the OpenSpec workflow documentation page so every new OpenSpec change task list includes a final documentation cartapacio update task before the required refactoring task; a change with no documentation impact must state that explicitly.
- Update documentation-referencing specifications so installation and changelog guidance point to the documentation notebook while `README.md` remains the entry point.

## Capabilities

### New Capabilities

- `project-documentation`: defines the Cartapacio documentation notebook, the concise README entry point, automated documentation validation, and the per-change requirement to update documentation as a final task.

### Modified Capabilities

- `release-installer`: installation, runtime dependency, in-place update, and changelog documentation references move from `README.md` to the `docs/installation.md` guide, with `README.md` linking to the documentation and changelog.
- `code-documentation`: the documentation workflow requirement also recognizes the project documentation cartapacio as the place where contributor-facing documentation lives.

## Impact

- Adds the `docs/` documentation notebook and `tests/docs_cartapacio.rs`.
- Rewrites `README.md` as a concise entry page linking to documentation pages.
- Updates `AGENTS.md`, `openspec/config.yaml`, `openspec/specs/release-installer/spec.md`, `openspec/specs/code-documentation/spec.md`, and creates `openspec/specs/project-documentation/spec.md`.
- No application runtime code, dependencies, note format, preferences, or packaging changes.

## Design overview

```mermaid
classDiagram
    direction LR
    class ReadmeEntry {
        +overview()
        +installCommand()
        +linksToDocs()
    }
    class DocumentationNotebook {
        +docs/
        +home.md
        +sections
    }
    class DocsValidationTest {
        +scanNotebook()
        +validateMetadataAndHeadings()
        +resolveInternalLinks()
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

The change gives documentation a single source of truth in a real notebook (single responsibility), reuses the existing notebook scanner, note loader, Markdown parser, and link resolver for validation instead of a parallel implementation (DRY), and keeps README short while avoiding any new documentation toolchain (KISS).
