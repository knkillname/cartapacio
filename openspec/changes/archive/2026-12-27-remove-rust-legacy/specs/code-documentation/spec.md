# Spec Delta

## REMOVED Requirements

### Requirement: Crate and module overview documentation
**Reason**: Replaced by TypeScript source and module overview documentation terminology.
**Migration**: Use the `Source and module overview documentation` requirement with the same TSDoc overview behavior.

### Requirement: Executable documentation examples
**Reason**: Replaced terminology and scenario naming from Rust doctests to TypeScript test-covered examples without changing behavior.
**Migration**: Use the `Documentation examples` requirement with the `Examples cover core workflows` scenario.

### Requirement: Warning-free documentation build
**Reason**: Replaced Rustdoc terminology with TypeDoc terminology without changing behavior.
**Migration**: Use the `Warning-free TypeDoc build` requirement with the `TypeDoc check passes` scenario.

## ADDED Requirements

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
