# Spec Delta

## MODIFIED Requirements

### Requirement: Sidebar notebook index
The sidebar MUST display the active notebook's pages as a nested navigation index matching the discovered page hierarchy. Every sidebar row MUST be an activatable page row with consistent page iconography and subpage indentation, including directory-backed implicit pages.

#### Scenario: Nested sections appear in the sidebar
- **WHEN** a notebook with nested pages and subpages is opened
- **THEN** the sidebar shows each page as a nested entry containing its subpages

#### Scenario: Folder-backed page appears once
- **WHEN** a notebook contains `Projects.md` and a `Projects/` folder with `Projects/Plan.md`
- **THEN** the sidebar shows one `Projects` row with `Plan` nested under it

#### Scenario: Implicit directory page is a normal row
- **WHEN** a notebook contains an `Archive/` folder without `Archive.md`
- **THEN** the sidebar shows `Archive` as an activatable page row with the same row treatment as other pages

### Requirement: Placeholder pages
The application MUST show a placeholder page with a heading and short guidance description when no notebook is open and when the active notebook has no pages, with Open Notebook… and New Notebook… actions on the no-notebook page. The no-notebook page MUST use a color illustration, and the empty-notebook page MUST use a neutral symbolic placeholder.

#### Scenario: No notebook open
- **WHEN** the application starts without an open notebook
- **THEN** the content area shows an illustration placeholder page with a heading, guidance, and Open Notebook… and New Notebook… actions

#### Scenario: Notebook without notes
- **WHEN** the open notebook contains no non-hidden folders or Markdown files
- **THEN** the content area shows a neutral symbolic placeholder page with a heading and guidance indicating that the notebook has no pages

## REMOVED Requirements

### Requirement: Empty folder placeholder
**Reason**: Unified page model remove separate folder rows; every directory-backed page opens an editable page instead of a placeholder.
**Migration**: Selecting a directory-backed page opens its implicit page draft in the editor; creating notes inside a page uses the New Note action or the page context menu.
