# Spec Delta

## MODIFIED Requirements

### Requirement: Rename a note
The user MUST be able to rename an open page from the inline title field or sidebar `Rename Page` dialog. Rename MUST apply the title's escaped slug to the `.md` file and bundle folder, preserve body and non-title metadata, reject collisions, and not write YAML `title`. A slug differing from the existing base only by case MUST keep existing filename casing.

#### Scenario: Rename succeeds
- **WHEN** the user commits a new title for an open page or confirms a new title in the sidebar rename dialog
- **THEN** the page content file is renamed in place to the new escaped slug, its sidebar entry shows the title derived from the new filename, and its body and other metadata stay unchanged

#### Scenario: Rename keeps subpages attached
- **WHEN** a page with subpages and asset files is renamed
- **THEN** its bundle folder is renamed with the page and all subpages and assets remain nested under it

#### Scenario: Rename implicit directory page
- **WHEN** the user renames a pending page backed only by a directory
- **THEN** its page folder is renamed and it remains a pending page without a `.md` file

#### Scenario: Open descendant follows page rename
- **WHEN** a subpage of the renamed page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Rename collision is rejected
- **WHEN** a page with the resulting file or folder name already exists in the parent folder
- **THEN** no file or folder is overwritten, an inline error appears in the inline title field or active dialog, and the original page stays unchanged

#### Scenario: Case-only slug keeps existing filename casing
- **WHEN** a page base is `Pending` and a committed title produces the escaped slug `pending`
- **THEN** no rename occurs, the page keeps `Pending` as its base and filename, and its display title remains `Pending`
