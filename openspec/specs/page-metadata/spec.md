# page-metadata Specification

## Purpose
Provides an accessible page properties surface for editing a page's tags and inspecting managed timestamps while preserving unknown YAML metadata.

## Requirements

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

### Requirement: Edit page tags
The properties dialog MUST let the user add and remove string tags as tokens, and MUST persist changes to the page's YAML `tags` list without modifying the body, timestamps beyond the normal save rule, or other metadata.

#### Scenario: Add a tag
- **WHEN** the user enters a new tag in the tags field and commits it
- **THEN** the tag appears as a token, is written to the YAML `tags` list, and survives reopening the page

#### Scenario: Remove a tag
- **WHEN** the user removes a tag token and the page saves
- **THEN** the tag is removed from the YAML `tags` list while all other tags remain

#### Scenario: Existing non-list tags stay safe
- **WHEN** a page's YAML `tags` value is not a list of strings
- **THEN** the properties dialog does not overwrite it and the existing value remains unchanged in the file

### Requirement: Show managed timestamps read-only
The properties dialog MUST display the page's managed `Created` and `Updated` timestamps as read-only property rows and MUST NOT allow editing them.

#### Scenario: Timestamps are visible but not editable
- **WHEN** the properties dialog is open for a page with valid front matter
- **THEN** `Created` and `Updated` rows show the timestamps and have no editable control

### Requirement: Properties dialog keyboard and accessibility
The properties dialog MUST give every control an accessible name, close with Esc or its cancel action, and keep tag editing operable by keyboard without relying on color alone.

#### Scenario: Keyboard dismissal
- **WHEN** the properties dialog is open and the user presses Esc
- **THEN** the dialog closes without applying uncommitted tag text and returns focus to the page

#### Scenario: Keyboard tag editing
- **WHEN** the user navigates the properties dialog with Tab and commits or removes tags with the keyboard
- **THEN** tags can be added and removed without a pointer and each token has an accessible label
