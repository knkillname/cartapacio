# Spec Delta

## MODIFIED Requirements

### Requirement: Standard navigation and no vault files

Every page row SHALL open through the normal application navigation path.
Category rows SHALL open the category browser. Activating a Wanted pages row
SHALL create the missing page at that path and open it in Edit. Opening,
refreshing, or closing the Special pages surface SHALL NOT create or modify
files in the vault.

#### Scenario: Opening a page

- **WHEN** the reader activates a page in All pages or Orphaned pages
- **THEN** the page opens as if chosen in the sidebar

#### Scenario: Opening a category

- **WHEN** the reader activates a category row
- **THEN** the category browser opens on that category

#### Scenario: Creating a wanted page

- **WHEN** the reader activates a Wanted pages row
- **THEN** the missing page is created at that path and opened in Edit

#### Scenario: Keeping the vault clean

- **WHEN** the reader opens, refreshes, and closes Special pages without
  activating a wanted row
- **THEN** the vault contents are unchanged
