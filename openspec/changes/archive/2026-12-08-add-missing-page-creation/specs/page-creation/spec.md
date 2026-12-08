# Spec Delta

## ADDED Requirements

### Requirement: Create a page from a missing target

Activating a missing internal page target SHALL create a page at that target's
resolved Wiki Folder path without opening the New Page dialog. The page SHALL use
the standard contract header and an H1 for its leaf name. Creation SHALL be
refused without changing the vault when the target is not a valid page path,
collides with existing content, has no existing parent location, or cannot be
written.

#### Scenario: Creating from a preview link

- **WHEN** a preview link targets the missing page `Projects/Notes`
- **THEN** `Projects/Notes.md` is created with the contract header and `# Notes`

#### Scenario: Creating from a Wanted pages row

- **WHEN** the reader activates the wanted path `Missing.md`
- **THEN** `Missing.md` is created

#### Scenario: Refusing an invalid target

- **WHEN** a missing target has an invalid page-name segment or a non-Markdown
  extension
- **THEN** no file is created and the application reports why

#### Scenario: Refusing a collision

- **WHEN** the target already exists as a page or a directory
- **THEN** no file is created and the application reports the collision

#### Scenario: Refusing a missing parent

- **WHEN** the target's parent location does not exist
- **THEN** no file is created and the application reports the missing location

#### Scenario: Opening the created page

- **WHEN** a missing target is created
- **THEN** the vault is rescanned, the page opens in Edit, and “Page Created” is
  shown
