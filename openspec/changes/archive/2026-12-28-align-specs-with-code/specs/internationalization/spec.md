# Spec Delta

## MODIFIED Requirements

### Requirement: Typed domain failures and localized presentation
Notebook domain errors MUST expose structured path-problem variants instead of free-form English reason strings. The presentation layer MUST map domain and runtime failures to complete localized user-facing messages that preserve existing UI state, wrapping technical filesystem detail in a localized template, and MUST NOT concatenate an English prefix with a domain reason fragment or show raw English domain reasons in user-facing UI.

#### Scenario: Hidden path is reported as a complete message
- **WHEN** a resource operation fails because the path contains a hidden component
- **THEN** the interface shows the complete localized resource-name message for that path problem and no raw domain reason text

#### Scenario: Filesystem failure is wrapped in a localized template
- **WHEN** a page or resource operation fails with an underlying filesystem error
- **THEN** the interface shows a complete localized message containing the technical error detail and preserves the existing failure state
