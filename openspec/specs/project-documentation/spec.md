# project-documentation Specification

## Purpose

Define the maintained changelog and the user/developer Sphinx documentation
site, including the visual conventions and apply/archive update rhythm that keep
the documentation accurate and easy to scan.

## Requirements

### Requirement: Changelog format

The project SHALL maintain a `CHANGELOG.md` that follows Keep a Changelog 1.1.0
and Semantic Versioning, with an `Unreleased` section, one dated section per
released version, and the project's emoji-heading convention.

#### Scenario: Recording a release

- **WHEN** a version is released
- **THEN** the changelog contains a dated version section with the applicable
  Added, Changed, Deprecated, Removed, Fixed, and Security categories

#### Scenario: Recording pending work

- **WHEN** notable changes are merged before the next release
- **THEN** they appear under the `Unreleased` section

### Requirement: Changelog audience

Changelog entries SHALL be written for non-technical end users. Each entry SHALL
describe a visible outcome or benefit in plain language and SHALL omit internal
class names, file paths, tests, refactors, and tooling unless they affect users.

#### Scenario: Describing a feature

- **WHEN** a user-visible feature is recorded
- **THEN** the entry says what the user can now do, not how it was implemented

#### Scenario: Keeping internal work out

- **WHEN** a change only alters tests, tooling, or internal structure
- **THEN** it does not appear as a user-facing changelog entry

### Requirement: Changelog version parity

The newest released changelog entry SHALL match the application version in
`src/cartapacio/__about__.py`.

#### Scenario: Checking the version

- **WHEN** the documentation tests run
- **THEN** the changelog and application versions agree

### Requirement: Changelog update after archive

After each `openspec-archive`, the user-visible changes from the archived change
SHALL be added to `CHANGELOG.md` under `Unreleased` in end-user language.

#### Scenario: Archiving a change

- **WHEN** a change is archived
- **THEN** its user-visible changes appear under `Unreleased` before the next
  release section is written

### Requirement: Sphinx documentation site

The project SHALL provide a Sphinx documentation site under `docs/` written in
MyST Markdown with Mermaid diagram support, and `hatch run docs` SHALL build its
HTML with warnings treated as errors.

#### Scenario: Building the site

- **WHEN** the maintainer runs `hatch run docs`
- **THEN** Sphinx writes the HTML site to `docs/_build/html` without warnings

#### Scenario: Catching a broken reference

- **WHEN** a page links to a missing document, heading, or diagram
- **THEN** the documentation build fails instead of publishing a broken page

### Requirement: User and developer guides

The documentation site SHALL be divided into a user guide and a developer guide.
The user guide SHALL cover installation, usage, and preview security. The
developer guide SHALL cover development, verification, packaging, maintenance,
release notes, the release checklist, and the changelog.

#### Scenario: Navigating the user guide

- **WHEN** a user opens the documentation index
- **THEN** the user guide reaches installation, usage, and preview security

#### Scenario: Navigating the developer guide

- **WHEN** a contributor opens the developer guide
- **THEN** it reaches development, verification, packaging, maintenance,
  release, and changelog material

### Requirement: Scannable documentation conventions

Every heading in the documentation site and changelog SHALL start with an emoji.
Pages SHALL use lists, tables, Mermaid diagrams, and the `TL;DR`, warning, tip,
`In detail`, and remember admonitions where they improve scanning.

#### Scenario: Checking heading style

- **WHEN** the documentation tests inspect every heading
- **THEN** each heading begins with an emoji before its text

#### Scenario: Checking visual elements

- **WHEN** the documentation tests inspect the site
- **THEN** they find Mermaid diagrams, tables, lists, and each required
  admonition type

### Requirement: Documentation update after apply

After each `openspec-apply`, the Sphinx documentation SHALL be updated to
describe any new or changed user or developer behavior before the change is
archived.

#### Scenario: Applying a change

- **WHEN** a change is applied
- **THEN** the affected user and developer pages describe the new behavior and
  `hatch run docs` still builds without warnings

### Requirement: Documentation verification

Automated tests SHALL keep the changelog format, audience, version parity, guide
split, heading emoji, visual elements, maintenance guidance, Sphinx
configuration, and required pages aligned, and `hatch run ci` SHALL build the
documentation.

#### Scenario: Running local checks

- **WHEN** the maintainer runs `hatch run ci`
- **THEN** the documentation tests and the warning-free Sphinx build must pass

#### Scenario: Drifting from the conventions

- **WHEN** the changelog loses a required section or uses internal jargon, a
  heading loses its emoji, or the site loses a required page
- **THEN** the documentation tests fail
