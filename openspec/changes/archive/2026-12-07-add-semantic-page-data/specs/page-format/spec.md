# Spec Delta

## ADDED Requirements

### Requirement: Optional metadata fields

A header MAY include `description`, `categories`, `tags`, `aliases`, `toc`, and
`redirect` in addition to the required fields. These fields SHALL be optional and
SHALL NOT change the required-field rules or the supported schema version. An
invalid optional value SHALL NOT reject the page.

#### Scenario: Parsing a header with optional fields

- **WHEN** a header contains required fields plus a valid description
- **THEN** the page is accepted and the description is available

#### Scenario: Keeping header rejection for required fields

- **WHEN** a header omits `created`
- **THEN** the page is still rejected as before, regardless of optional fields
