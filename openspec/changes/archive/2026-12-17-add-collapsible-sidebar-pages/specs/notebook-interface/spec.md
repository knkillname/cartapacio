# Spec Delta

## MODIFIED Requirements

### Requirement: Sidebar notebook index
The sidebar MUST display the active notebook's pages as a nested navigation index matching the discovered page hierarchy. Every sidebar row MUST be an activatable page row with consistent page iconography and subpage indentation, including directory-backed implicit pages. Pages with subpages MUST expose an accessible collapse/expand control while leaf pages MUST NOT; branches default to expanded, preserve state across refreshes, and reveal the active page by expanding collapsed ancestors.

#### Scenario: Nested sections appear in the sidebar
- **WHEN** a notebook with nested pages and subpages is opened
- **THEN** the sidebar shows each page as a nested entry containing its subpages

#### Scenario: Folder-backed page appears once
- **WHEN** a notebook contains `Projects.md` and a `Projects/` folder with `Projects/Plan.md`
- **THEN** the sidebar shows one `Projects` row with `Plan` nested under it

#### Scenario: Implicit directory page is a normal row
- **WHEN** a notebook contains an `Archive/` folder without `Archive.md`
- **THEN** the sidebar shows `Archive` as an activatable page row with the same row treatment as other pages

#### Scenario: Pages with subpages collapse and expand
- **WHEN** the user activates the disclosure control on a page that has subpages
- **THEN** all descendant rows are hidden while collapsed, shown again when expanded, and the page row itself remains selectable and activatable for its own page

#### Scenario: Leaf pages have no disclosure control
- **WHEN** the sidebar displays a page with no subpages
- **THEN** that row shows no collapse/expand control and keeps its existing direct page-row treatment

#### Scenario: Active page reveals collapsed ancestors
- **WHEN** navigation opens a page nested under one or more collapsed ancestors
- **THEN** those ancestors expand so the active page and its row are visible and selected in the sidebar

#### Scenario: Expansion state survives sidebar refresh
- **WHEN** the sidebar rebuilds during navigation, saving, or other refreshes in the active notebook while page paths remain unchanged
- **THEN** collapsed and expanded branches retain their state and no notebook files are modified

#### Scenario: Sidebar disclosure controls are accessible
- **WHEN** sidebar disclosure controls are inspected with accessibility tools and operated with the keyboard
- **THEN** each control exposes an accessible name identifying its page and expanded/collapsed state, is operable with pointer and keyboard activation, and toggling it does not open or switch the page
