# Spec Delta

## MODIFIED Requirements

### Requirement: Page CRUD tools
The server MUST expose tools to create pages/subpages, update page content, rename/move pages, and Trash-delete pages for folder and `.zip` notebooks while preserving Cartapacio note markers, managed timestamps, filename-derived display titles, heading rules, pending materialization, link rewrites, and atomic conflict-safe storage updates; updating a page title MUST apply the escaped slug filename rename; deletions MUST persist a restorable Trash entry before removal when active.

#### Scenario: Create and update a page safely
- **WHEN** a client creates a titled page or subpage and later updates it with the expected content hash in a folder or `.zip` notebook
- **THEN** the note is created or rewritten atomically with managed front matter, refreshed timestamps, filename-derived display title, and the old hash is rejected after another change

#### Scenario: Updating a page title renames its slug filename
- **WHEN** a client updates a page with a new title through the page update tool
- **THEN** the page file and bundle are renamed to the title's escaped slug and the returned title is derived from the new filename

#### Scenario: Rename and move preserve bundles and links
- **WHEN** a client renames or moves a page with subpages and relative links in a folder or `.zip` notebook
- **THEN** the content file and bundle move together and relative page/asset links are rewritten without touching unrelated entries

#### Scenario: Delete is recoverable
- **WHEN** a client deletes a page and later lists or restores Trash from a folder or `.zip` notebook
- **THEN** exact bytes and bundle structure are restorable until permanent deletion, and failed Trash persistence leaves the notebook archive or folder unchanged

#### Scenario: Archive mutations commit atomically
- **WHEN** a client performs a multi-write page, resource, or rename mutation in an authorized `.zip` notebook
- **THEN** the logical operation produces one atomic archive replacement, unchanged entries remain intact, and a failed commit leaves the previous archive usable
