# code-documentation Specification

## Purpose

Defines how Cartapacio documents its TypeScript codebase with TSDoc comments and generated TypeDoc documentation so contributors can understand module responsibilities, invariants, and algorithms directly from source and generated documentation.

## Requirements

### Requirement: Public item documentation
Every exported item in the core library, including modules, types, interfaces, constants, functions, and classes, MUST have documentation comments that state its purpose and relevant contract details such as arguments, return values, errors, invariants, or capability requirements.

#### Scenario: Public API item is documented
- **WHEN** documentation is generated for an exported type, interface, field, constant, function, or class
- **THEN** the generated page includes a human-written description of that item

#### Scenario: Fallible operation documents errors
- **WHEN** a documented exported function can fail or return an error union
- **THEN** its documentation describes the failure conditions and error shape

### Requirement: Internal algorithm documentation
Non-exported types, helpers, and non-obvious algorithms MUST have concise documentation comments or inline comments explaining intent, invariants, and non-trivial steps, especially for Markdown parsing, link rewriting, note-file handling, notebook scanning, path containment, search ranking, and editor decorations.

#### Scenario: Non-trivial algorithm is explained
- **WHEN** a contributor reads a helper that manipulates Markdown spans, note paths, front matter, or task markers
- **THEN** documentation or comments explain why the algorithm is structured that way and any ordering or boundary assumptions

#### Scenario: UI helper intent is documented
- **WHEN** a contributor reads a non-obvious UI state or interaction helper in Vue or Electron modules
- **THEN** a comment explains its role and any accessibility, focus, or security constraint it preserves

### Requirement: Documentation coverage enforcement
Undocumented exported core library items MUST fail strict documentation verification through the configured lint or TypeDoc validation settings, with test-only support code exempted where appropriate.

#### Scenario: Missing public documentation is caught
- **WHEN** an exported core item is added without documentation comments
- **THEN** the configured lint or documentation check reports the missing documentation during strict checks

#### Scenario: Test support code does not block checks
- **WHEN** test-only support code is compiled under test configuration
- **THEN** its helper items do not cause documentation coverage failures

### Requirement: Documented documentation workflow
The project documentation and contributor instructions MUST describe how to build and open the generated API documentation, how to run the warning-free documentation check alongside the existing verification commands, and where the project documentation cartapacio lives.

#### Scenario: Contributor finds documentation commands
- **WHEN** a contributor reads `README.md`, the `docs/` documentation notebook, or `AGENTS.md`
- **THEN** they find the commands to build API documentation and verify it with warnings denied

### Requirement: Source and module overview documentation
The TypeScript core root and each source module MUST start with a documentation comment describing the module's responsibility, its main types or workflows, and any important invariants or algorithm outlines. Vue components MUST document their props, emits, and non-obvious accessibility or lifecycle constraints.

#### Scenario: Module overviews are present
- **WHEN** a contributor opens any module under `src/core/`, `src/electron/`, or `src/renderer/`
- **THEN** the file begins with a documentation overview that explains what the module owns and its key behavior

#### Scenario: Generated documentation links modules
- **WHEN** a contributor generates documentation for the core API
- **THEN** the generated TypeDoc documentation describes Cartapacio's isomorphic core and helps navigate to its modules

### Requirement: Documentation examples
Representative exported core workflows MUST include runnable examples covered by automated tests or compile-checked TypeScript snippets.

#### Scenario: Examples cover core workflows
- **WHEN** the test suite runs
- **THEN** documentation examples for representative note, task, link, and state operations execute successfully as tests or compile-checked snippets

#### Scenario: Broken example fails verification
- **WHEN** a documentation example stops compiling or fails an assertion
- **THEN** the test or typecheck command exits with a non-zero status

### Requirement: Warning-free TypeDoc build
Generating documentation for the core library MUST succeed with warnings treated as errors, including broken documentation links where supported by the documentation generator.

#### Scenario: TypeDoc check passes
- **WHEN** a contributor runs the documented documentation check command with warnings denied
- **THEN** TypeDoc completes successfully and produces HTML documentation for the core library

#### Scenario: Broken documentation link fails check
- **WHEN** a documentation comment contains an unresolved documentation link or unsupported tag
- **THEN** the documentation build check fails and reports the broken link
