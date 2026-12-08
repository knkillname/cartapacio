# Design

## Context

See `proposal.md`. Cartapacio already declares a `cartapacio` console script,
an application ID, AppStream metadata, a GSettings schema, and hicolor icons.
Ubuntu 26.10 packages both Python dependencies (`python3-yaml` and
`python3-markdown-it`) and every required GI typelib. The release therefore does
not need a bundled runtime or a private virtualenv.

## Decisions

### 1. Standard Debian packaging

Use `debhelper` compatibility 13, `dh-python`, and `pybuild` with the existing
Hatchling backend. `python3-hatchling` and `python3-build` are build
dependencies; `pybuild-plugin-pyproject` supplies the build-system bridge.

### 2. System Python and standard paths

The package is `Architecture: all`. `pybuild` installs the Python package into
`/usr/lib/python3/dist-packages`, and `dh_python3` generates the console script
in `/usr/bin`. Desktop, AppStream, icon, and schema files install under
`/usr/share` through `debian/cartapacio.install`.

### 3. Runtime dependencies

Declare `${python3:Depends}`, `python3-gi`, `python3-yaml`,
`python3-markdown-it`, `gir1.2-gtk-4.0`, `gir1.2-adw-1`,
`gir1.2-gtksource-5`, `gir1.2-webkit-6.0`, and `gir1.2-spelling-1`.
No Python dependency is vendored.

### 4. Version 0.1.0

The first signed-off package is `0.1.0`. The version stays in
`src/cartapacio/__about__.py`; the Debian changelog and AppStream release entry
must match it. Tests enforce that parity.

### 5. Local build and CI commands

`hatch run ci` runs `hatch check` and the full coverage suite. `hatch run
package` runs `dpkg-buildpackage -us -uc -b`, moves the `.deb` into `dist/`, and
leaves the packaging tools as a separate prerequisite. This keeps the common
developer loop fast while making the package build explicit.

### 6. Packaging tests

Unit tests parse `debian/control`, `debian/changelog`, `debian/install`,
`pyproject.toml`, and the AppStream metainfo. They assert the package name,
architecture, version parity, required dependencies, installed paths, and the
existence of the referenced assets. The real `.deb` build remains a manual
`hatch run package` verification because it needs debhelper and dpkg tools.

## Risks / Trade-offs

- **Missing build tools** → The README and `hatch run package` fail clearly;
  users install `debhelper`, `dh-python`, `python3-hatchling`,
  `python3-build`, and `pybuild-plugin-pyproject`.
- **Distribution drift** → Runtime dependency names are asserted by tests and
  documented for Ubuntu 26.04 and 26.10.
- **Schema compilation** → Install the XML source under the standard schema
  directory and rely on `dh_installgsettings` or the package's post-install
  compilation path.
- **Version drift** → One test compares the application, changelog, and
  AppStream versions.
