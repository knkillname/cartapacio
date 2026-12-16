# code-documentation Specification

## Purpose

Defines how Cartapacio documents its Rust codebase with Rust's built-in documentation comments so contributors can understand module responsibilities, invariants, and algorithms directly from source and generated documentation.

## Requirements

### Requirement: Crate and module overview documentation
The crate root and each library module MUST start with inner documentation comments describing the module's responsibility, its main types or workflows, and any important invariants or algorithm outlines.

#### Scenario: Module overviews are present
- **WHEN** a contributor opens any library module under `src/`
- **THEN** the file begins with a `//!` overview that explains what the module owns and its key behavior

#### Scenario: Crate documentation links modules
- **WHEN** a contributor builds documentation for the crate root
- **THEN** the crate-level documentation describes Cartapacio's core library and helps navigate to its modules

### Requirement: Public item documentation
Every public item in the library, including modules, structs, enums, fields, constants, functions, and methods, MUST have documentation comments that state its purpose and any relevant contract details such as arguments, return values, errors, panics, or invariants.

#### Scenario: Public API item is documented
- **WHEN** documentation is generated for a public struct, enum, field, constant, function, or method
- **THEN** the generated page includes a human-written description of that item

#### Scenario: Fallible operation documents errors
- **WHEN** a documented public function can return an error
- **THEN** its documentation includes an error section describing the failure conditions

### Requirement: Internal algorithm documentation
Non-public types, helpers, and non-obvious algorithms in the library and UI modules MUST have concise documentation comments or inline comments explaining intent, invariants, and non-trivial steps, especially for Markdown parsing, link rewriting, note-file handling, notebook scanning, and sidebar or preview logic.

#### Scenario: Non-trivial algorithm is explained
- **WHEN** a contributor reads a helper that manipulates Markdown spans, note paths, front matter, or task markers
- **THEN** documentation or comments explain why the algorithm is structured that way and any ordering or boundary assumptions

#### Scenario: UI helper intent is documented
- **WHEN** a contributor reads a non-obvious UI state or interaction helper in the GTK modules
- **THEN** a comment explains its role and any GTK or accessibility constraint it preserves

### Requirement: Executable documentation examples
Representative public core workflows MUST include fenced Rust examples in their documentation comments, and those examples MUST compile and run as doctests.

#### Scenario: Doctests cover core workflows
- **WHEN** the test suite runs
- **THEN** documentation examples for representative note, task, link, and state operations execute successfully as doctests

#### Scenario: Broken example fails verification
- **WHEN** a documentation example stops compiling or fails an assertion
- **THEN** the test command exits with a non-zero status

### Requirement: Warning-free documentation build
Generating documentation for the library and binary MUST succeed with warnings treated as errors, including broken intra-documentation links.

#### Scenario: Rustdoc check passes
- **WHEN** a contributor runs the documented documentation build command with warnings denied
- **THEN** rustdoc completes successfully and produces HTML documentation for the crate

#### Scenario: Broken documentation link fails check
- **WHEN** a documentation comment contains an unresolved intra-documentation link
- **THEN** the documentation build check fails and reports the broken link

### Requirement: Documentation coverage enforcement
Undocumented public library items MUST be reported as warnings or errors by the lint configuration used during verification, with test-only support code exempted where appropriate.

#### Scenario: Missing public documentation is caught
- **WHEN** a public library item is added without documentation comments
- **THEN** the configured lint reports the missing documentation during strict checks

#### Scenario: Test support code does not block checks
- **WHEN** test-only support code is compiled under test configuration
- **THEN** its helper items do not cause documentation coverage failures

### Requirement: Documented documentation workflow
The project documentation and contributor instructions MUST describe how to build and open the generated API documentation, how to run the warning-free documentation check alongside the existing verification commands, and where the project documentation cartapacio lives.

#### Scenario: Contributor finds documentation commands
- **WHEN** a contributor reads `README.md`, the `docs/` documentation notebook, or `AGENTS.md`
- **THEN** they find the commands to build private-item documentation and verify it with warnings denied
