# page-move Specification

## Purpose

Preview and apply page moves with exact impact information while preserving display names and links.

## Requirements

### Requirement: Move impact preview

The application SHALL compute the pages moved, files moved, links updated, and
unmanaged HTML links for a proposed move without changing the vault. The
preview SHALL match the executed summary.

#### Scenario: Previewing a move

- **WHEN** a page with a namespace and inbound links is moved
- **THEN** the summary reports the same pages, files, and links as the executed move

#### Scenario: Collision preview

- **WHEN** the destination already exists
- **THEN** the preview fails with a collision error and writes nothing

### Requirement: Move Page dialog

The Move Page action SHALL present an `Adw.Dialog` with a destination picker, a
path preview, an impact summary, a validation message, Cancel, and Move.

#### Scenario: Opening the dialog

- **WHEN** Move Page runs on a page
- **THEN** the dialog shows the destination picker, preview, impact, and buttons

#### Scenario: Excluding the current location

- **WHEN** the page is inside a section
- **THEN** that section is not offered as a destination

#### Scenario: Excluding nested destinations

- **WHEN** a destination is the page itself or below it
- **THEN** it is not offered

### Requirement: Execute the move

Confirming a move SHALL relocate the page file and its namespace, update
inbound and outgoing links, and preserve every H1. It SHALL rescan the vault,
open the moved page, and show a summary toast. Cancel SHALL leave the vault
unchanged.

#### Scenario: Moving a page with a namespace

- **WHEN** `Projects/Notes` with `Projects/Notes/Child` moves to `Archive`
- **THEN** `Archive/Notes.md` and `Archive/Notes/Child.md` exist and the H1s are unchanged

#### Scenario: Rewriting links

- **WHEN** another page linked to the moved page or child
- **THEN** its links point at the new paths

#### Scenario: Confirming feedback

- **WHEN** the move succeeds
- **THEN** a toast reports the page and link counts

#### Scenario: Cancelling

- **WHEN** the dialog is closed without moving
- **THEN** the original files and links are unchanged

### Requirement: Page-only action

`win.move-page` SHALL do nothing when the current selection is a section or
empty.

#### Scenario: Moving a section

- **WHEN** Move Page runs on a section
- **THEN** no dialog opens and no file changes
