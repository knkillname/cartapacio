# Spec Delta

## MODIFIED Requirements

### Requirement: Source file line limit
Every TypeScript, Vue, and CSS source file in the repository MUST contain no more than 1000 lines, and the test/verification suite MUST fail with a report naming each offending file and its line count when the limit is exceeded.

#### Scenario: Source files stay within the line limit
- **WHEN** `npm run check:limits` runs during verification
- **THEN** it checks every repository source file outside generated, dependency, docs, and local scratch directories and exits with status code 0 when every file has at most 1000 lines

#### Scenario: Oversized source file is rejected
- **WHEN** a source file contains more than 1000 lines
- **THEN** the limit check exits with a non-zero status and reports the offending file path and line count
