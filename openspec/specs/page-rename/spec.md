# page-rename Specification

## Purpose

Preview and apply page renames with exact impact information while refusing invalid names and collisions.

## Requirements

### Requirement: Rename impact preview

The application SHALL compute the pages moved, files moved, links updated, and
unmanaged HTML links for a proposed rename without changing the vault. The
preview SHALL match the executed summary.

#### Scenario: Previewing a rename

- **WHEN** a page with a child and inbound links is renamed in the dialog
- **THEN** the summary reports the same pages, files, and links as the executed rename

#### Scenario: Previewing raw HTML

- **WHEN** an affected document contains a raw HTML link
- **THEN** the preview counts it as unmanaged and leaves it untouched

#### Scenario: Collision preview

- **WHEN** the destination already exists
- **THEN** the preview fails with a collision error and writes nothing

### Requirement: Rename Page dialog

The Rename Page action SHALL present an `Adw.Dialog` with a prefilled page name,
a path preview, an impact summary, a validation message, Cancel, and Rename. The
name SHALL be selected for editing.

#### Scenario: Opening the dialog

- **WHEN** Rename Page runs on a page
- **THEN** the name is prefilled, selected, and the path preview is shown

#### Scenario: Showing the impact

- **WHEN** the name changes to a valid new name
- **THEN** the summary shows how many pages and links will update

### Requirement: Rename validation

Rename SHALL be insensitive for invalid names, unchanged names, and
case-insensitive collisions.

#### Scenario: Invalid name

- **WHEN** the name contains a space
- **THEN** Rename is insensitive and the dialog explains the rule

#### Scenario: Unchanged name

- **WHEN** the name equals the current leaf
- **THEN** Rename is insensitive and the dialog asks for a different name

#### Scenario: Collision

- **WHEN** another page already uses the name
- **THEN** Rename is insensitive and the dialog reports the collision

### Requirement: Execute the rename

Confirming a rename SHALL update the page H1, path, namespace, and all affected
links. It SHALL rescan the vault, open the renamed page, and show a summary
toast. Cancel SHALL leave the vault unchanged.

#### Scenario: Renaming a page

- **WHEN** `w` is renamed to `W`
- **THEN** `W.md` and `W/Child.md` exist, the H1 is `# W`, and inbound links point at the new paths

#### Scenario: Confirming feedback

- **WHEN** the rename succeeds
- **THEN** a toast reports the page and link counts

#### Scenario: Cancelling

- **WHEN** the dialog is closed without renaming
- **THEN** the original file and links are unchanged

### Requirement: Page-only action

`win.rename-page` SHALL do nothing when the current selection is a section or
empty.

#### Scenario: Renaming a section

- **WHEN** Rename Page runs on a section
- **THEN** no dialog opens and no file changes
