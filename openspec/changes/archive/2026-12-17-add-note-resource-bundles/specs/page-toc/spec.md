# Spec Delta

## ADDED Requirements

### Requirement: Resources view hides table of contents
When the temporary Resources mode is active, the Contents side panel and its header toggle MUST be hidden and `F9` MUST have no effect. This hiding MUST be transient and MUST NOT overwrite the stored `toc_open` visibility; returning to Read view restores the previously chosen visibility when headings and the capability remain available.

#### Scenario: Resources mode hides the Contents panel and toggle
- **WHEN** a page with headings and the `toc` capability enabled is switched to Resources mode
- **THEN** the Contents side panel and its header toggle are hidden while the page's Resource Explorer is shown

#### Scenario: F9 is inert in Resources mode
- **WHEN** Resources mode is active and the user presses `F9`
- **THEN** no Contents panel appears and the stored `toc_open` value remains unchanged

#### Scenario: Returning to Read restores stored visibility
- **WHEN** the user leaves Resources mode and returns to Read view with headings and the capability still enabled
- **THEN** the Contents panel restores the visibility previously chosen with the header toggle or `F9`
