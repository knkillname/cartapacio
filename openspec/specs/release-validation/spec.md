# release-validation Specification

## Purpose

Define the end-to-end lifecycle coverage and reproducible performance budgets
that prove Cartapacio works on realistic Wiki Folders before release.

## Requirements

### Requirement: End-to-end page lifecycle

The project SHALL provide an end-to-end test that exercises create, edit,
preview, rename, move, search, delete, and undo through the application's real UI
controls.

#### Scenario: Completing the lifecycle

- **WHEN** the end-to-end test creates a page, edits it, previews it, renames
  it, moves it, searches for it, deletes it, and undoes the deletion
- **THEN** every step observes the expected UI state and filesystem result

### Requirement: Large-vault generator

The project SHALL generate a deterministic Wiki Folder with 5,000 pages, at
least 50 sections, assets, and links without checking the generated files into
version control.

#### Scenario: Generating the performance vault

- **WHEN** the performance test builds the large vault
- **THEN** scanning finds 5,000 pages, the sections, and the assets

### Requirement: Performance budgets

The measured release budgets on the documented machine SHALL be: 5,000-page
scan under 3 seconds, search query under 300 milliseconds, preview render under
150 milliseconds, and a bulk rename/rewrite under 30 seconds.

#### Scenario: Staying within the budgets

- **WHEN** the performance suite runs on the documented machine
- **THEN** each measurement is at or below its budget

### Requirement: Separate performance command

`hatch run ci` SHALL run checks and the full coverage suite without performance
tests, and `hatch run perf` SHALL run the performance suite.

#### Scenario: Running local CI

- **WHEN** the maintainer runs `hatch run ci`
- **THEN** performance tests are excluded and the normal suite passes

#### Scenario: Running performance checks

- **WHEN** the maintainer runs `hatch run perf`
- **THEN** the performance tests run and report their timings
