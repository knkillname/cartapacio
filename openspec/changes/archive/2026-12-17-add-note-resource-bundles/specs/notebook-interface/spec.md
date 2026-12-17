# Spec Delta

## MODIFIED Requirements

### Requirement: Sidebar notebook index
The sidebar MUST display active notebook pages as a nested index matching the discovered hierarchy, including pending pages backed by directories with pages and excluding asset-only folders and unmanaged files. Every sidebar row MUST be an activatable page row with consistent iconography and indentation. Pages with subpages MUST expose an accessible collapse/expand control; branches default expanded, preserve state across refreshes, and reveal the active page.

#### Scenario: Nested sections appear in the sidebar
- **WHEN** a notebook with nested pages and subpages is opened
- **THEN** the sidebar shows each page as a nested entry containing its subpages

#### Scenario: Folder-backed page appears once
- **WHEN** a notebook contains marker-valid `Projects.md` and a `Projects/` folder with marker-valid `Projects/Plan.md`
- **THEN** the sidebar shows one `Projects` row with `Plan` nested under it

#### Scenario: Implicit directory page is a normal row
- **WHEN** a notebook contains `Journal/2026/12/2026-12-17.md` with intermediate directories lacking sibling `.md` files while asset-only folders exist elsewhere
- **THEN** the sidebar shows `Journal`, `2026`, and `12` as activatable pending page rows with the same row treatment as other pages and omits asset-only folders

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

### Requirement: Placeholder pages
The application MUST show a placeholder page with a heading and short guidance description when no notebook is open and when the active notebook has no pages, with Open Notebook… and New Notebook… actions on the no-notebook page and a New Page action on the empty-notebook page. The no-notebook page MUST use a color illustration, and the empty-notebook page MUST use a neutral symbolic placeholder.

#### Scenario: No notebook open
- **WHEN** the application starts without an open notebook
- **THEN** the content area shows an illustration placeholder page with a heading, guidance, and Open Notebook… and New Notebook… actions

#### Scenario: Notebook without notes
- **WHEN** the open notebook contains no discovered pages, even if unmanaged files or asset-only folders exist
- **THEN** the content area shows a neutral symbolic placeholder page with a heading, page-creation guidance, and a New Page action that creates a page in the notebook root

### Requirement: Contextual header bar controls
The content header bar MUST keep a small, context-relevant set of controls: it MUST NOT duplicate the Open Notebook action already in the primary menu, MUST hide New Page when no notebook is open, and MUST group remaining navigation, creation, page, view, and mode controls with hidden-when-empty `spacer` separators while preserving contextual visibility and tooltips. The view group MUST expose a `Resources` toggle for an open page in Read or Resources view, hidden in Edit and Tasks view.

#### Scenario: No notebook opens with a minimal header
- **WHEN** no notebook is open
- **THEN** the content header omits Open Notebook and New Page while the placeholder still offers Open Notebook… and New Notebook…

#### Scenario: Open notebook shows contextual controls only
- **WHEN** a notebook is open and a page is in Read view with history, headings, and the Tasks plugin enabled
- **THEN** the header shows Back/Forward, New Page, Page Menu, Tasks, Resources, Table of Contents, and Edit without duplicating Open Notebook, and hides controls unavailable in the current context

#### Scenario: Header groups are visually separated
- **WHEN** the header controls are inspected
- **THEN** spacer separators group navigation, creation, page actions, view toggles, and mode controls without leaving orphan separators when a group is hidden
