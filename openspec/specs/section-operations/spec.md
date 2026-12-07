# section-operations Specification

## Purpose

Rename and move sections with exact impact previews while updating descendants and links and preserving page H1s.

## Requirements

### Requirement: Section rename and move preview

The application SHALL compute the pages moved, files moved, links updated, and
unmanaged HTML links for a proposed section rename or move without changing the
vault. The preview SHALL match the executed summary.

#### Scenario: Previewing a section rename

- **WHEN** `Projects` is renamed to `Renamed`
- **THEN** the preview reports the same pages, files, and links as the executed rename

#### Scenario: Previewing a section move

- **WHEN** `Projects/Design` is moved under `Archive`
- **THEN** the preview reports the same pages, files, and links as the executed move

#### Scenario: Collision preview

- **WHEN** the destination already exists
- **THEN** the preview fails with a collision error and writes nothing

### Requirement: Section dialogs

The Rename Section and Move Section actions SHALL present an `Adw.Dialog` with
Cancel and a suggested confirm button. Rename SHALL show a prefilled name entry
and path preview. Move SHALL show a destination picker and path preview. Both
SHALL show an impact summary and a validation message.

#### Scenario: Opening Rename Section

- **WHEN** Rename Section runs on `Projects`
- **THEN** the name is prefilled with `Projects` and the path preview is shown

#### Scenario: Opening Move Section

- **WHEN** Move Section runs on a section
- **THEN** the picker excludes the current parent and the source/nested sections

### Requirement: Section validation

Rename SHALL be insensitive for invalid names, unchanged names, and
case-insensitive collisions. Move SHALL be insensitive when no valid destination
exists.

#### Scenario: Invalid section name

- **WHEN** the name contains a space
- **THEN** the confirm button is insensitive and the dialog explains the rule

#### Scenario: Section collision

- **WHEN** another section already uses the name
- **THEN** the confirm button is insensitive and the dialog reports the collision

### Requirement: Execute section changes

Confirming a section change SHALL move its directory and descendants, update
inbound and outgoing links, and leave every page H1 unchanged. It SHALL rescan
the vault, open the new section, and show a summary toast. Cancel SHALL leave
the vault unchanged.

#### Scenario: Renaming a section

- **WHEN** `Projects` is renamed to `Renamed`
- **THEN** descendant paths change, links are updated, and H1s are unchanged

#### Scenario: Moving a section

- **WHEN** `Projects` is moved under `Archive`
- **THEN** `Archive/Projects/...` exists, links are updated, and H1s are unchanged

#### Scenario: Confirming feedback

- **WHEN** the change succeeds
- **THEN** a toast reports the section, page, and link counts

#### Scenario: Cancelling

- **WHEN** the dialog is closed without confirming
- **THEN** the original section and links are unchanged

### Requirement: Section-only actions

`win.rename-section` and `win.move-section` SHALL do nothing when the current
selection is a page or empty.

#### Scenario: Running on a page

- **WHEN** a section action runs while a page is selected
- **THEN** no dialog opens and no file changes
