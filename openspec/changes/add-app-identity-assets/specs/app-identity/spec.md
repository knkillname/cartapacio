# Spec Delta

## ADDED Requirements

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
