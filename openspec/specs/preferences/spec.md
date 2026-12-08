# preferences Specification

## Purpose

Complete the standard primary-menu destinations with modal Preferences, About,
and Keyboard Shortcuts dialogs.

## Requirements

### Requirement: Preferences dialog

The Preferences action SHALL present an `Adw.PreferencesDialog` with an
Appearance group and a Wiki Folder group. The Wiki group SHALL show the current
folder path, a Change Folder action, and an invalid-file count with a Review
control.

#### Scenario: Opening preferences

- **WHEN** the Preferences action runs
- **THEN** an `Adw.PreferencesDialog` is presented with both groups

#### Scenario: Showing the Wiki Folder

- **WHEN** a vault is loaded and Preferences opens
- **THEN** the Wiki group shows the resolved folder path

#### Scenario: Reporting invalid files

- **WHEN** the scan reported ignored or colliding files
- **THEN** the Wiki group shows their count and enables Review

#### Scenario: Changing the folder

- **WHEN** the Change Folder control is activated
- **THEN** the existing Open Folder action runs

### Requirement: Immediate, persistent appearance

The Appearance choice SHALL offer Follow System, Light, and Dark. Changing it
SHALL apply the Adwaita colour scheme immediately and SHALL store the
preference in settings. An open vault's `cartapacio.yaml` appearance override
SHALL take precedence over the stored app-wide choice.

#### Scenario: Choosing Dark

- **WHEN** Dark is selected and the current vault has no appearance override
- **THEN** the style manager uses the dark scheme and the stored appearance is `dark`

#### Scenario: Reopening preferences

- **WHEN** Preferences opens after a stored choice
- **THEN** the appearance row shows that choice

#### Scenario: Keeping a vault override

- **WHEN** Dark is selected while the current vault overrides appearance with Light
- **THEN** the stored app default becomes Dark and the open vault stays Light

### Requirement: About dialog

The About action SHALL present an `Adw.AboutDialog` with the application name,
icon, version, developer, MIT license, website, and issue tracker.

#### Scenario: Opening About

- **WHEN** the About action runs
- **THEN** the dialog reports Cartapacio, its version, MIT license, and project links

### Requirement: Keyboard shortcuts dialog

The Keyboard Shortcuts action SHALL present an `Adw.ShortcutsDialog` grouped
into categories that list the actual application accelerators.

#### Scenario: Listing shortcuts

- **WHEN** the Keyboard Shortcuts action runs
- **THEN** the dialog lists General, Navigation, Editing, and Search shortcuts including `Ctrl+F`, `F9`, and the editing shortcuts

### Requirement: Actions and accelerators

Preferences SHALL be bound to `Ctrl+,` and Keyboard Shortcuts to `Ctrl+?`. Both
actions SHALL be registered on the window.

#### Scenario: Opening preferences from the keyboard

- **WHEN** `Ctrl+,` is pressed
- **THEN** the Preferences dialog opens

#### Scenario: Opening shortcuts from the keyboard

- **WHEN** `Ctrl+?` is pressed
- **THEN** the shortcuts dialog opens

### Requirement: Modal dialogs

Preferences, About, and Keyboard Shortcuts SHALL be presented as modal dialogs
parented to the primary window rather than as independent stacked windows.

#### Scenario: Returning to the page

- **WHEN** a dialog is closed
- **THEN** the previously displayed page or section remains in the primary window
