# Spec Delta

## ADDED Requirements

### Requirement: Open missing page links as drafts
An internal relative `.md` link that resolves safely inside the notebook, is not ignored, and points to no existing file or pending page MUST open an editable Edit draft for the target page. The draft MUST NOT create any file until modified and saved; saving then writes the target path with managed marker front matter.

#### Scenario: Missing page link opens a draft without creating a file
- **WHEN** a page contains `[New idea](new-idea.md)` and `new-idea.md` does not exist
- **THEN** Edit view opens a draft titled from the link label or destination stem and no file is created

#### Scenario: Saving the modified draft creates the linked page
- **WHEN** the user edits the opened draft and saves it with Done or `Ctrl+S`
- **THEN** `new-idea.md` is written at the linked path with managed front matter and a valid `mime` marker

#### Scenario: Leaving the draft unedited writes nothing
- **WHEN** a missing page link is opened and the user leaves the draft without modifying it
- **THEN** no file or directory is created for the target page

### Requirement: Open asset links with the system handler
A relative Markdown link whose destination resolves to an existing non-note file inside the notebook, including a `.md` file without the Cartapacio marker, MUST open with the operating system default handler and MUST NOT be parsed, edited, or rewritten as a note. Launcher failure MUST show a brief toast and keep the current page open.

#### Scenario: Markdown file without marker opens with the system handler
- **WHEN** a page contains a relative link to `assets/notes.md` and that file lacks a valid Cartapacio marker header
- **THEN** the system default handler opens `notes.md` and the file is not treated as a page

#### Scenario: Other asset link opens with the system handler
- **WHEN** a page links to an existing relative asset such as `X/report.pdf`
- **THEN** the operating system default handler opens that file

#### Scenario: System handler failure shows feedback
- **WHEN** the system handler cannot launch the linked asset
- **THEN** a brief toast error is shown and the current page remains open

### Requirement: Render broken and pending link states
Read view MUST distinguish available links from unresolved links with a broken-link semantic color and a non-color underline cue while available links remain visibly underlined. Pending `.md` destinations, missing assets, escaping destinations, and ignored targets are broken; tooltips and accessible descriptions identify the state, and pending `.md` links remain activatable to open drafts.

#### Scenario: Available link uses normal link styling
- **WHEN** Read view displays a link to an existing marker-valid page, an existing asset, or a valid external scheme
- **THEN** the link uses the available link color and normal underline styling

#### Scenario: Pending page link is marked broken but remains activatable
- **WHEN** Read view displays a relative link to a missing `.md` page
- **THEN** the link uses broken-link styling and activating it opens the target draft

#### Scenario: Missing asset or escaping link is marked broken
- **WHEN** Read view displays a link to a missing asset, an ignored target, or a destination escaping the notebook
- **THEN** the link is styled as broken and activating it shows a toast error without creating or opening files

#### Scenario: Broken state is not conveyed by color alone
- **WHEN** Read view renders available and broken links, including in high-contrast mode
- **THEN** broken links keep a distinct non-color underline cue and expose destination and state through tooltip or accessible description

### Requirement: Rewrite asset destinations in moved page bundles
After a page is renamed or moved, relative destinations in inline links and images of all pages, including the renamed or moved page's own body, that resolved to a file inside the moved page bundle MUST be rewritten to the corresponding new relative path.

#### Scenario: Rename rewrites asset links inside the renamed page
- **WHEN** `Projects.md` contains `![Diagram](Projects/diagram.svg)` and `Projects` is renamed to `Work`
- **THEN** the image destination in `Work.md` is rewritten to `Work/diagram.svg`

#### Scenario: Move rewrites referencing asset links
- **WHEN** `home.md` contains `![Logo](Projects/logo.png)` and page `Projects` moves to `archive/Projects`
- **THEN** `home.md` now references `archive/Projects/logo.png`

## MODIFIED Requirements

### Requirement: Follow internal Markdown note links
An inline Markdown link whose destination is a relative `.md` path MUST resolve inside the notebook and open the target page in Read view when activated in Read view, including a pending page whose sibling `.md` file does not exist yet, which opens in Edit view as a draft.

#### Scenario: Link in the same folder
- **WHEN** a page contains `[Other](other.md)` with a valid Cartapacio marker and the user activates that link in Read view
- **THEN** `other.md` opens in Read view in the content area and its sidebar row is shown as active

#### Scenario: Link through nested folders
- **WHEN** a page at `notes/a.md` contains `[Parent](../parent.md)` and the user activates that link
- **THEN** the page at `parent.md` in the notebook root opens in Read view

#### Scenario: Link to an implicit directory page
- **WHEN** a page contains `[Projects](projects.md)`, the `projects/` pending page folder exists with pages beneath it, and `projects.md` does not
- **THEN** the `Projects` pending page opens in Edit view as an editable draft without creating `projects.md`

### Requirement: Reject missing or escaping targets
When an internal Markdown link resolves outside the notebook root, targets an ignored folder, or points to a missing non-Markdown asset destination, the application MUST show a brief toast error and keep the current page open. Missing `.md` page links open drafts and existing non-note assets open through the system handler.

#### Scenario: Escaping target
- **WHEN** the user activates a relative link that resolves outside the notebook root
- **THEN** a toast error is shown, no external file is opened, and the current page remains open

#### Scenario: Missing target
- **WHEN** the user activates a relative link to a non-Markdown asset that does not exist or whose target lies inside a configured ignored folder
- **THEN** a toast error is shown, no file is created, and ignored files are not opened or modified

### Requirement: Rewrite links on rename or move
After a page is successfully renamed or moved, relative `.md` destinations in inline Markdown links of all other pages that resolved to the old page path or any moved descendant path MUST be rewritten to the corresponding new relative path.

#### Scenario: Rename updates referencing notes
- **WHEN** `a.md` contains `[B](b.md)` and page `b.md` is renamed to `beta.md`
- **THEN** `a.md` now contains a link to `beta.md`

#### Scenario: Move updates relative paths
- **WHEN** `notes/c.md` contains `[B](../b.md)` and page `b.md` moves to `archive/b.md`
- **THEN** `notes/c.md` now links to `../archive/b.md`

#### Scenario: Parent page rename updates descendant links
- **WHEN** `a.md` contains `[Plan](projects/plan.md)` and page `Projects` is renamed so its content and subpages move under `work.md` and `work/`
- **THEN** `a.md` now links to `work/plan.md`

#### Scenario: Implicit parent rename updates links
- **WHEN** `a.md` contains `[Projects](projects.md)` and the pending `projects/` page is renamed to `work/`
- **THEN** `a.md` now links to `work.md`
