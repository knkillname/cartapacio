# Spec Delta

## MODIFIED Requirements

### Requirement: Open page properties
The secondary page menu and every sidebar page-row context menu MUST include a `Properties` item without an ellipsis that opens a modal properties dialog for the targeted page. The dialog MUST show a tagged `Tags` field, read-only `Created` and `Updated` rows, and, when the `page-information` capability is enabled, collapsible Page Information sections; when disabled only the base properties appear.

#### Scenario: Properties opens from page menu
- **WHEN** the user activates `Properties` from the open page's secondary menu
- **THEN** a modal properties dialog for that page opens with focus on the tags field, shows the page's tags and managed timestamps, and includes the Page Information sections when the capability is enabled

#### Scenario: Properties opens from sidebar page context menu
- **WHEN** the user activates `Properties` from the context menu of a sidebar page row
- **THEN** a modal properties dialog opens for that clicked page with focus on the tags field, shows its base properties and capability-enabled Page Information sections, and leaves the open editor content, page selection, and navigation history unchanged

#### Scenario: Properties menu availability matches entry point
- **WHEN** no page is open in the content area
- **THEN** the header page menu is unavailable, while sidebar page rows still offer `Properties` for the clicked page

#### Scenario: Properties works for implicit directory pages
- **WHEN** the user opens `Properties` for a pending page directory from its sidebar context menu
- **THEN** the dialog opens for that page with an empty tags list and read-only managed timestamps, and adding a tag materializes its content file as a normal first save with managed front matter and the `mime` marker

#### Scenario: Disabled page information leaves base properties
- **WHEN** the `page-information` capability is disabled and the user opens Properties for a page
- **THEN** the dialog shows only the tags editor and read-only managed timestamp rows, with no Page Information sections
