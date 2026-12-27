# Spec Delta

## MODIFIED Requirements

### Requirement: Automated documentation notebook validation
The repository test suite MUST include an automated check that validates the documentation cartapacio through the project's TypeScript notebook scanner, note loader, Markdown parser, and link resolver so missing pages, malformed metadata, missing headings, or broken internal links fail verification.

#### Scenario: Valid documentation passes validation
- **WHEN** `npm test` runs the documentation notebook check against the repository's `docs/` folder
- **THEN** the check succeeds for valid pages and links

#### Scenario: Broken documentation fails validation
- **WHEN** a documentation page has malformed front matter, lacks a matching title heading, or links to a missing internal page
- **THEN** the documentation validation test fails with a clear message identifying the page or destination
