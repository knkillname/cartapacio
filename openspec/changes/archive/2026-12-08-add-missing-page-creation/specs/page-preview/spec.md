# Spec Delta

## MODIFIED Requirements

### Requirement: Report broken links

Activating a local link whose page target is missing SHALL create that page at
the resolved Wiki Folder path and open it for editing. A local link that does
not resolve to a creatable page SHALL show an `Adw.Toast` and SHALL leave the
current page visible.

#### Scenario: Following a broken link

- **WHEN** a link points to the missing local page `Projects/Notes`
- **THEN** the page is created and opened in Edit

#### Scenario: Following a non-page broken link

- **WHEN** a link points to a missing non-page path
- **THEN** a "Page not found" toast appears and the current page remains

#### Scenario: Failing to create a page

- **WHEN** the missing page cannot be created
- **THEN** a toast explains the failure and the current page remains
