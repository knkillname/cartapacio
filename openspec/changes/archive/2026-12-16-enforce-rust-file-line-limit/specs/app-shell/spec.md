# app-shell Specification

## ADDED Requirements

### Requirement: Rust source file line limit
Every Rust source file in the repository MUST contain no more than 1000 lines, and the test suite MUST fail with a report naming each offending file and its line count when the limit is exceeded.

#### Scenario: Source files stay within the line limit
- **WHEN** `cargo test` runs
- **THEN** it checks every repository `.rs` file outside `.git/`, `target/`, and local `tmp/` scratch directories and exits with status code 0 when every file has at most 1000 lines

#### Scenario: Oversized source file is rejected
- **WHEN** a Rust source file contains more than 1000 lines
- **THEN** `cargo test` exits with a non-zero status and reports the offending file path and line count
