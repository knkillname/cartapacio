# packaging Specification

## Purpose

Define the reproducible Debian package that installs Cartapacio and its desktop
integration on Ubuntu using system Python and distribution packages.

## Requirements

### Requirement: Debian package build

A clean checkout SHALL build a Debian package named `cartapacio` whose version
matches `src/cartapacio/__about__.py` and whose architecture is `all`.

#### Scenario: Building the package

- **WHEN** the build dependencies are installed and the maintainer runs
  `hatch run package`
- **THEN** a `cartapacio_<version>_all.deb` is produced in `dist/`

#### Scenario: Version parity

- **WHEN** the Debian changelog, application version, and AppStream release
  entry are inspected
- **THEN** they all report the same version

### Requirement: Installed files

The package SHALL install the Python package, the `cartapacio` command, the
desktop entry, AppStream metadata, hicolor icons, and the GSettings schema in
their standard system locations.

#### Scenario: Installing the package

- **WHEN** the user installs the `.deb` with `apt`
- **THEN** `cartapacio --version` works and the application appears in the
  desktop app grid with its icon and metadata

### Requirement: System dependencies

The package SHALL depend on Ubuntu's Python and GI packages and SHALL NOT
bundle a private Python runtime or virtualenv.

#### Scenario: Installing on Ubuntu

- **WHEN** the package is installed on Ubuntu 26.04 or 26.10
- **THEN** apt resolves PyYAML, markdown-it-py, PyGObject, GTK 4, libadwaita,
  GtkSourceView 5, WebKitGTK 6.0, and libspelling from the distribution

### Requirement: Local verification commands

The project SHALL expose `hatch run ci` for checks and tests and `hatch run
package` for the Debian build.

#### Scenario: Running CI locally

- **WHEN** the maintainer runs `hatch run ci`
- **THEN** Ruff, Pyrefly, and the full coverage suite run

#### Scenario: Building separately from CI

- **WHEN** the maintainer runs `hatch run package`
- **THEN** the package builds without making `hatch run ci` require packaging
  tools

### Requirement: Packaging documentation

The README SHALL list the build prerequisites and the package and install
commands.

#### Scenario: Following the release documentation

- **WHEN** a maintainer reads the packaging section
- **THEN** they can install the build dependencies, build the `.deb`, install
  it with apt, and launch Cartapacio
