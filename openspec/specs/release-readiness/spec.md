# release-readiness Specification

## Purpose

Define the checked, waived, and documented evidence required to sign off a
Cartapacio release and its native package.

## Requirements

### Requirement: Release acceptance checklist

The release SHALL include a checklist that covers the HIG gate, accessibility,
adaptive layout, feedback patterns, dialogs, menus, writing, icons, packaging,
and performance, with every item checked or explicitly waived with a reason.

#### Scenario: Signing off the release

- **WHEN** the maintainer reads the release checklist
- **THEN** every item has a check, a command or test reference, or a waiver
  reason, and no unchecked item remains

### Requirement: Release notes and limitations

The release SHALL document its feature set, installation command, preview
security model, and known limitations.

#### Scenario: Reading the release notes

- **WHEN** a user opens the release notes for `0.1.0`
- **THEN** they find the native package command, the JavaScript/CSP security
  model, and the known limitations

### Requirement: Signed-off package

The release checklist SHALL record the signed-off `.deb`, its checksum, and the
commands used to validate it.

#### Scenario: Verifying the artifact

- **WHEN** the maintainer compares the checklist with `dist/`
- **THEN** the recorded checksum matches the package built for the release

### Requirement: Documentation contract

Automated tests SHALL keep the release documents aligned with the application
version and required sections.

#### Scenario: Running the documentation tests

- **WHEN** the release documents are missing, outdated, or contain an open
  checklist item
- **THEN** the documentation tests fail
