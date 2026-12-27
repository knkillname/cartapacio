# project-documentation Specification

## Purpose

Defines the project documentation notebook, the concise README entry point, automated validation of that notebook, and the OpenSpec requirement to keep documentation current in every change.

## Requirements

### Requirement: Documentation cartapacio notebook
The repository MUST keep its detailed project documentation in a `docs/` folder that forms a valid Cartapacio notebook: every page MUST have YAML front matter with a non-empty `title` and managed timestamps, begin with a level-one heading matching its display title, and link to other pages using relative `.md` destinations that resolve inside the documentation notebook.

#### Scenario: Documentation folder scans as a notebook
- **WHEN** the `docs/` folder is scanned as a Cartapacio notebook
- **THEN** it exposes the documentation pages and section subpages in a page tree with `home.md` as the landing page

#### Scenario: Documentation pages have managed metadata and headings
- **WHEN** a documentation page is loaded with the note loader
- **THEN** it has non-empty `title`, `created`, and `updated` metadata and its body starts with a level-one heading matching the title

#### Scenario: Documentation internal links resolve
- **WHEN** a documentation page contains a relative `.md` link
- **THEN** resolving that link from the page within the documentation notebook succeeds instead of reporting a missing or escaping target

#### Scenario: Documentation covers project areas
- **WHEN** a reader opens the documentation home page
- **THEN** they can reach pages covering installation, user features, note format, development workflow, and collaboration

### Requirement: Self-demonstrating feature examples
Documentation pages for optional Markdown capabilities and shell plugins MUST include concrete examples using the feature itself, so opening the documentation notebook in Cartapacio demonstrates the feature instead of only describing it. LaTeX Math MUST show inline and display formulas, Mermaid Diagrams MUST include a fenced Mermaid diagram, Tasks MUST include Markdown task items, and Table of Contents and Page Information MUST explain how the open documentation page demonstrates their behavior.

#### Scenario: LaTeX Math page shows rendered formulas
- **WHEN** a reader opens the LaTeX Math page in Read view with the capability enabled
- **THEN** the page displays at least one inline formula and one display formula alongside the TeX source example

#### Scenario: Mermaid Diagrams page shows a rendered diagram
- **WHEN** a reader opens the Mermaid Diagrams page in Read view with the capability enabled
- **THEN** the page renders a fenced Mermaid diagram and explains the fallback in Edit view or with the capability disabled

#### Scenario: Tasks page shows task items
- **WHEN** a reader opens the Tasks page in Read view with Tasks Explorer enabled
- **THEN** the page contains Markdown task items that render as checkboxes and appear in the Tasks view

#### Scenario: Interactive capabilities point to their live behavior
- **WHEN** a reader opens the Table of Contents or Page Information page
- **THEN** the page explains how its headings and metadata demonstrate that capability in the open documentation notebook

### Requirement: Concise README documentation entry point
`README.md` MUST remain a concise repository landing page containing the project overview, the one-line release installation command, links to the `docs/` documentation notebook and its main sections, and links to `CHANGELOG.md` and `LICENSE`; detailed user and contributor guidance MUST live in the documentation notebook instead of being duplicated in `README.md`.

#### Scenario: README points to the documentation notebook
- **WHEN** a reader opens `README.md`
- **THEN** it links to `docs/home.md` and the main documentation pages

#### Scenario: README keeps the quick install entry
- **WHEN** a reader opens the Quick Start section of `README.md`
- **THEN** the one-line release installation command and a link to the installation guide are shown

#### Scenario: README links release and license files
- **WHEN** a reader opens `README.md`
- **THEN** it links to `CHANGELOG.md` for release history and `LICENSE` for the project license

### Requirement: Documentation updates in every OpenSpec change
`openspec/config.yaml` and `AGENTS.md` MUST require every OpenSpec change task list to include a final task that updates the relevant `docs/` cartapacio pages or explicitly records that no documentation page change is required, placed before the required final refactoring task. That documentation task MUST keep front matter `updated` timestamps and relative links current.

#### Scenario: New change task list includes documentation update
- **WHEN** a contributor drafts tasks for a new OpenSpec change
- **THEN** the project OpenSpec task rule requires a final documentation cartapacio update task before the refactoring task

#### Scenario: Change with documentation impact updates the notebook
- **WHEN** a change alters user-facing behavior, installation, note format, or contributor workflow
- **THEN** its final documentation task updates the affected `docs/` pages, refreshes their `updated` timestamps, and verifies internal links still resolve

#### Scenario: Change with no documentation impact records that explicitly
- **WHEN** a change affects no documentation page
- **THEN** its final documentation task explicitly records that no documentation cartapacio update is needed

### Requirement: Automated documentation notebook validation
The repository test suite MUST include an automated check that validates the documentation cartapacio through the project's TypeScript notebook scanner, note loader, Markdown parser, and link resolver so missing pages, malformed metadata, missing headings, or broken internal links fail verification.

#### Scenario: Valid documentation passes validation
- **WHEN** `npm test` runs the documentation notebook check against the repository's `docs/` folder
- **THEN** the check succeeds for valid pages and links

#### Scenario: Broken documentation fails validation
- **WHEN** a documentation page has malformed front matter, lacks a matching title heading, or links to a missing internal page
- **THEN** the documentation validation test fails with a clear message identifying the page or destination
