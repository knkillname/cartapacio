# deletion Specification

## Purpose

Delete pages and sections safely through the platform trash with clear consequence previews and destructive confirmation.

## Requirements

### Requirement: Deletion preview

The application SHALL report the pages, attachments, and inbound links affected
by a proposed page or section deletion without changing the vault.

#### Scenario: Previewing a page delete

- **WHEN** a page with a child, an attachment, and inbound links is considered
- **THEN** the preview reports those pages, attachments, and links

#### Scenario: Previewing a section delete

- **WHEN** a section with descendants and inbound links is considered
- **THEN** the preview reports its pages and links

#### Scenario: Missing target

- **WHEN** the page or section does not exist
- **THEN** the preview fails with a not-found error

### Requirement: Delete a page safely

Confirming a page deletion SHALL move the page Markdown file and its namespace
directory to the platform trash. Other content SHALL remain unchanged.

#### Scenario: Deleting a page with a namespace

- **WHEN** `w.md` and `w/` are deleted
- **THEN** both appear in the trash and no longer exist in the vault

#### Scenario: Deleting a page without a namespace

- **WHEN** a page with no same-named directory is deleted
- **THEN** only its Markdown file is trashed

### Requirement: Delete a section safely

Confirming a section deletion SHALL move the whole section directory and its
descendants to the platform trash.

#### Scenario: Deleting a section

- **WHEN** `Projects` is deleted
- **THEN** `Projects/` appears in the trash and the vault no longer contains it

### Requirement: Confirmation dialog

Deletion SHALL present an `Adw.AlertDialog` that names the target and reports
the page, attachment, and link consequences. Cancel SHALL be the default and
close response. Delete SHALL use the destructive appearance.

#### Scenario: Showing the dialog

- **WHEN** Delete Page or Delete Section runs
- **THEN** the dialog shows the target, consequences, Cancel, and destructive Delete

#### Scenario: Cancelling

- **WHEN** the dialog is cancelled
- **THEN** no file changes

### Requirement: Refresh after deletion

After a successful deletion the application SHALL rescan the vault, remove the
deleted pages from search results, update the tree, and show a deletion toast.

#### Scenario: Refreshing the tree

- **WHEN** a page or section is deleted
- **THEN** the sidebar and section overview no longer show it

#### Scenario: Refreshing search

- **WHEN** a deleted page is searched
- **THEN** it no longer appears in the results

#### Scenario: Confirming feedback

- **WHEN** deletion succeeds
- **THEN** a "Page Deleted" or "Section Deleted" toast appears

### Requirement: Type-specific actions

`win.delete-page` SHALL do nothing for sections and `win.delete-section` SHALL
do nothing for pages.

#### Scenario: Wrong selection

- **WHEN** a page delete action runs on a section
- **THEN** no dialog opens and no file changes
