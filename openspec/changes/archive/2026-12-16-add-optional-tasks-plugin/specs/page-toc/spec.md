# Spec Delta

## MODIFIED Requirements

### Requirement: Toggleable table of contents
The `toc` capability MUST be registered enabled by default, appear in Preferences as `Table of Contents`, and add a Contents section to Read view only when enabled and the rendered document contains at least one heading with extractable text.

#### Scenario: Enabled table of contents appears
- **WHEN** the `toc` capability is enabled and the open page body contains headings
- **THEN** Read view shows a Contents section listing those headings

#### Scenario: Capability is enabled by default
- **WHEN** no preferences file exists or preferences fall back to defaults
- **THEN** the `toc` capability resolves active and its Preferences switch is on

#### Scenario: Page without headings omits section
- **WHEN** the `toc` capability is enabled and the open page body contains no headings
- **THEN** Read view shows no Contents section or empty toggle

#### Scenario: Disabled table of contents is absent
- **WHEN** the `toc` capability is disabled
- **THEN** Read view shows no Contents section regardless of page headings

#### Scenario: Edit view hides table of contents
- **WHEN** the user enters Edit view
- **THEN** the Contents section is hidden and raw Markdown source remains editable without extra page-extra widgets
