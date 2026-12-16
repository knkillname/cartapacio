# Spec Delta

## MODIFIED Requirements

### Requirement: Follow internal Markdown note links
An inline Markdown link whose destination is a relative `.md` path MUST resolve inside the notebook and open the target page in the application when activated in the preview, including an implicit directory page whose sibling `.md` file does not exist yet.

#### Scenario: Link in the same folder
- **WHEN** a page contains `[Other](other.md)` and the user activates that link in the preview
- **THEN** `other.md` opens in the content area and its sidebar row is shown as active

#### Scenario: Link through nested folders
- **WHEN** a page at `notes/a.md` contains `[Parent](../parent.md)` and the user activates that link
- **THEN** the page at `parent.md` in the notebook root opens

#### Scenario: Link to an implicit directory page
- **WHEN** a page contains `[Projects](projects.md)`, the `projects/` page folder exists, and `projects.md` does not
- **THEN** the `Projects` page opens as an editable draft without creating `projects.md`

### Requirement: Reject missing or escaping targets
When an internal page link points to neither an existing `.md` file nor an implicit directory page, or resolves outside the notebook root, the application MUST show a brief toast error and keep the current page open.

#### Scenario: Missing target
- **WHEN** the user activates a relative page link whose target has no `.md` file and no same-stem folder
- **THEN** a toast error is shown and the current page remains open unchanged

#### Scenario: Escaping target
- **WHEN** the user activates a relative link that resolves outside the notebook root
- **THEN** a toast error is shown, no external file is opened, and the current page remains open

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
- **WHEN** `a.md` contains `[Projects](projects.md)` and the implicit `projects/` page is renamed to `work/`
- **THEN** `a.md` now links to `work.md`
