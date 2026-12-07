# app-identity Specification

## Purpose

Define the durable desktop identity of Cartapacio so the application, its settings, and its desktop integration agree on one name and one set of metadata.

## Requirements

### Requirement: Identity consistency

The application ID `io.github.knkillname.Cartapacio` SHALL be used consistently by the application object, the GSettings schema, the desktop entry, the AppStream metainfo, and the icon names.

#### Scenario: Matching identifiers

- **WHEN** the metadata test compares the application code with the files under `data/`
- **THEN** every application identifier equals `io.github.knkillname.Cartapacio`

#### Scenario: Mismatched identifier

- **WHEN** any file under `data/` declares a different application identifier
- **THEN** the identity test fails and reports the mismatched file

### Requirement: Desktop entry

The project SHALL provide a desktop entry named `io.github.knkillname.Cartapacio.desktop` that starts Cartapacio, identifies itself as an application, runs without a terminal, and uses the Cartapacio icon.

#### Scenario: Valid desktop entry

- **WHEN** `desktop-file-validate` runs against the desktop entry
- **THEN** it exits with status 0 and reports no errors

#### Scenario: Launches Cartapacio

- **WHEN** the desktop entry's `Exec` command is read
- **THEN** it invokes `cartapacio` and the entry's icon name matches the application ID

### Requirement: AppStream metadata

The project SHALL provide AppStream metainfo named `io.github.knkillname.Cartapacio.metainfo.xml` with the application ID, name, summary, description, licenses, launchable desktop ID, developer, homepage, issue tracker, and content rating.

#### Scenario: Valid metainfo

- **WHEN** `appstreamcli validate --no-net` runs against the metainfo file
- **THEN** it exits with status 0

#### Scenario: Launchable points at the desktop entry

- **WHEN** the metainfo is read
- **THEN** its launchable desktop ID is `io.github.knkillname.Cartapacio.desktop`

#### Scenario: Project links

- **WHEN** the metainfo is read
- **THEN** its homepage is `https://github.com/knkillname/cartapacio` and its issue tracker is `https://github.com/knkillname/cartapacio/issues`

### Requirement: Application icons

The project SHALL provide a scalable full-colour application icon and a scalable symbolic application icon under the hicolor icon theme, named after the application ID.

#### Scenario: Icon files exist

- **WHEN** the icon directories are inspected
- **THEN** both `io.github.knkillname.Cartapacio.svg` and `io.github.knkillname.Cartapacio-symbolic.svg` exist under `hicolor/scalable/apps`

#### Scenario: Desktop entry icon resolves

- **WHEN** the desktop entry's icon name is resolved against the shipped icons
- **THEN** a full-colour icon with that name exists

### Requirement: Raster application icons

The project SHALL export the full-colour application icon at 32, 64, 128, and
256 pixels under the hicolor icon theme, using the application ID as the file
name.

#### Scenario: Exported sizes

- **WHEN** the hicolor icon directories are inspected
- **THEN** each expected size contains a PNG whose pixel dimensions match its directory

#### Scenario: Regenerating exports

- **WHEN** `hatch run icons` completes
- **THEN** every raster icon is rendered again from the scalable SVG

### Requirement: Desktop presentation identity

The desktop entry SHALL carry the application name, generic name, comment,
categories, keywords, startup notification, and window class.

#### Scenario: Application menu entry

- **WHEN** the desktop entry is read
- **THEN** its Name is `Cartapacio`, its Categories include `Utility;TextEditor;`, and its StartupWMClass matches the application ID

#### Scenario: Comment matches AppStream

- **WHEN** the desktop entry and metainfo are compared
- **THEN** the desktop Comment equals the metainfo summary

### Requirement: AppStream presentation assets

The metainfo SHALL declare categories, keywords, a homepage, an issue tracker, a
VCS URL, a content rating, at least one default screenshot, and a release whose
version matches the package version.

#### Scenario: Validating the metainfo

- **WHEN** `appstreamcli validate --no-net` runs
- **THEN** it exits with status 0

#### Scenario: Screenshot assets

- **WHEN** a screenshot source is read
- **THEN** a matching 1280×720 PNG exists under `data/screenshots/`

#### Scenario: Release version

- **WHEN** the latest release is compared with `__about__.__version__`
- **THEN** the versions match

### Requirement: About dialog parity

The About dialog SHALL show the same name, summary, version, application icon,
homepage, issue tracker, developer, and license as the shipped metadata.

#### Scenario: Opening About

- **WHEN** the About action is activated
- **THEN** its fields equal the corresponding metainfo, package, and application values
