# Spec Delta

## MODIFIED Requirements

### Requirement: Toggleable page information capability
The `page-information` capability MUST be registered enabled by default, appear in Preferences as `Page Information` with a description of the Read-view information panel, and show the collapsible page information panel in Read view only while enabled.

#### Scenario: Enabled panel appears in Read view
- **WHEN** the capability is enabled and a page is open in Read view
- **THEN** Read view shows a collapsible `Page Information` section with the available page information subsections

#### Scenario: Capability is enabled by default
- **WHEN** no preferences file exists or preferences fall back to defaults
- **THEN** the `page-information` capability resolves active and its Preferences switch is on

#### Scenario: Disabled panel is absent
- **WHEN** the capability is disabled
- **THEN** Read view shows no page information panel or toggle

#### Scenario: Edit view hides panel
- **WHEN** the user enters Edit view
- **THEN** the page information panel is hidden and raw Markdown remains editable

#### Scenario: Toggling capability updates the open page
- **WHEN** the user enables or disables the capability while a page is open in Read view
- **THEN** the panel appears or disappears without restarting the application or modifying the note
