# Spec Delta

## MODIFIED Requirements

### Requirement: Documentation coverage enforcement
Undocumented exported core library items MUST fail strict documentation verification through the configured lint or TypeDoc validation settings, with test-only support code exempted where appropriate.

#### Scenario: Missing public documentation is caught
- **WHEN** an exported core item is added without documentation comments
- **THEN** the configured lint or documentation check reports the missing documentation during strict checks

#### Scenario: Test support code does not block checks
- **WHEN** test-only support code is compiled under test configuration
- **THEN** its helper items do not cause documentation coverage failures
