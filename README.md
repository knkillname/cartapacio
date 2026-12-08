# cartapacio

[![PyPI - Version](https://img.shields.io/pypi/v/cartapacio.svg)](https://pypi.org/project/cartapacio)
[![PyPI - Python Version](https://img.shields.io/pypi/pyversions/cartapacio.svg)](https://pypi.org/project/cartapacio)

-----

## Table of Contents

- [Installation](#installation)
- [Documentation](#documentation)
- [Example Wiki](#example-wiki)
- [Development](#development)
- [Test Fixtures](#test-fixtures)
- [End-to-End and Performance](#end-to-end-and-performance)
- [Debug Commands](#debug-commands)
- [Settings and Metadata](#settings-and-metadata)
- [Packaging](#packaging)
- [Release](#release)
- [Running](#running)
- [License](#license)

## Installation

```console
pip install cartapacio
```

## Documentation

- [Documentation home](docs/index.md)
- [User guide](docs/user/index.md)
- [Developer guide](docs/developer/index.md)
- [Changelog](CHANGELOG.md)

## Example Wiki

`examples/quixote` is a complete Wiki Folder written in the voice of Don
Quixote, with 22 pages and one attachment. It is meant to be opened, browsed,
and edited, so you can see how pages, sections, page namespaces, attachments,
links, tables, and task lists work together. See
[`examples/README.md`](examples/README.md) for a guided tour.

Open a disposable copy:

```console
hatch run example
```

The task copies the example to `/tmp/cartapacio-example` and starts Cartapacio
with that copy, so experiments never modify the repository. Run it again to
reset the example.

A short tour:

- Start at **Home**, the dashboard with the state of the house, open projects,
  and the week's duties.
- Follow **Projects** to see decision pages, status tables, and checklists.
- Open **People → Sancho Panza** to see a page namespace: Sancho's daily log,
  his letter to Teresa, and a plain-text proverb collection attached to him.
- Browse **Books** for reading notes and a reading queue, then **Chronicles**
  and **Places** for the narrative pages that tie the links together.
- Switch to edit mode to change a page, add a child page, or attach a file. The
  disposable copy makes it safe to try.

Open the checked-in copy instead when you want to read the source directly:

```console
hatch run cartapacio --vault examples/quixote
```

The timestamps are fictional and fixed so the example stays deterministic.

## Development

Development requires [Hatch](https://hatch.pypa.io/) 1.18 or newer and Python 3.13 or newer.

Cartapacio targets GNOME, so the host needs the GTK stack available to Hatch:

- PyGObject
- GTK 4
- libadwaita
- GTKSourceView 5
- WebKitGTK 6.0
- libspelling

On Debian and Ubuntu:

```console
sudo apt install python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-gtksource-5 gir1.2-webkit-6.0 gir1.2-spelling-1 libglib2.0-bin desktop-file-utils appstream xvfb
```

Run the checks from the repository root:

```console
hatch check
hatch check --fix
hatch run oo
hatch test --cover
```

- `hatch check` runs Ruff and Pyrefly.
- `hatch check --fix` applies lint and formatting fixes.
- `hatch run oo` checks that application and tooling source keep behavior inside classes and use underscore-free module names.
- `hatch test --cover` runs the test suite and enforces the 90% coverage gate on the `cartapacio` source package.

Run the UI layer under a virtual display when no display is available:

```console
xvfb-run -a hatch test tests/ui -q
```

Verify that Hatch can see the host GTK stack:

```console
hatch run python -c "from cartapacio.bindings import Adw, Gtk; print(Gtk.get_major_version(), Adw.get_major_version())"
```

Verify the editor, preview, and spelling libraries:

```console
hatch run python -c "import gi; gi.require_version('GtkSource', '5'); gi.require_version('WebKit', '6.0'); gi.require_version('Spelling', '1'); from gi.repository import GtkSource, Spelling, WebKit; print(GtkSource.get_major_version(), gi.get_required_version('WebKit'), hasattr(Spelling, 'Checker'))"
```

It prints `5 6.0 True` when the native stack is complete.

## Test Fixtures

The checked-in test fixtures live at `tests/fixtures/vaults/basic` and
`tests/fixtures/vaults/links`. They use fixed front-matter timestamps and cover
valid pages, sections, page namespaces, attachments, invalid files, Unicode
names, leading digits, case variants, and Markdown link forms. The case-variant
fixture expects a case-sensitive filesystem.

Refresh the disposable vault used by manual recipes:

```console
hatch run fixture
```

This replaces `/tmp/cartapacio-test` with a fresh copy of the `basic` fixture:

```console
hatch run python -m cartapacio --vault /tmp/cartapacio-test
```

## End-to-End and Performance

The end-to-end suite drives the real UI through create → edit → preview →
rename → move → search → delete → undo:

```console
hatch test tests/e2e -q
```

The performance suite builds a temporary 5,000-page vault with 50 sections,
assets, and links to a hub:

```console
hatch run perf
```

Measured on the release machine (12 logical CPUs, 14 GiB RAM, Wayland, Ubuntu
26.10):

| Measurement | Budget | Measured |
| --- | --- | --- |
| 5,000-page scan | < 3 s | 1.248 s |
| Search query | < 300 ms | 1 ms |
| Preview render | < 150 ms | 0.2 ms |
| Bulk rename/rewrite | < 30 s | 3.313 s |

`hatch run ci` excludes the `performance` marker; the full performance run is
always explicit through `hatch run perf`.

## Debug Commands

Inspect how Cartapacio scans a Wiki Folder without opening the application:

```console
hatch run python -m cartapacio.debug scan --vault tests/fixtures/vaults/basic
```

The command prints sections with a trailing slash, pages, assets, unsupported
pages, ignored files with their reasons, and case-insensitive page collisions.

Resolve every page link against the vault:

```console
hatch run python -m cartapacio.debug links --vault tests/fixtures/vaults/links
```

Managed links print their resolved page, asset, directory, external, or broken
target. Raw HTML links print as unmanaged.

Print the link graph, wanted paths, and orphaned pages:

```console
hatch run python -m cartapacio.debug graph --vault tests/fixtures/vaults/links
```

Inspect alias resolution and redirect problems:

```console
hatch run python -m cartapacio.debug aliases --vault tests/fixtures/vaults/links
```

Search page titles and bodies:

```console
hatch run python -m cartapacio.debug search --vault tests/fixtures/vaults/basic --query roadmap
```

The index lives in the XDG cache, never in the Wiki Folder, and can be rebuilt
at any time.

## Settings and Metadata

Cartapacio stores window size, maximized state, appearance, and the last vault
in the GSettings schema at
`data/io.github.knkillname.Cartapacio.gschema.xml`. Compile it before the first
manual launch; Hatch points `GSETTINGS_SCHEMA_DIR` at `data/`, so the compiled
schema is discovered automatically:

```console
hatch run schemas
```

The compiled file (`data/gschemas.compiled`) is a build artifact and is not
committed. Verify that the schema is discoverable and that the default
appearance is `follow-system`:

```console
hatch run python -c "from gi.repository import Gio; print(Gio.Settings.new('io.github.knkillname.Cartapacio').get_string('appearance'))"
```

Desktop integration lives under `data/`: the desktop entry, the AppStream
metainfo, the schema, and the full-colour and symbolic hicolor icons. Validate
the schema, desktop entry, and metainfo with the host tools:

```console
glib-compile-schemas --strict data
desktop-file-validate data/io.github.knkillname.Cartapacio.desktop
appstreamcli validate --no-net data/io.github.knkillname.Cartapacio.metainfo.xml
```

Check that the application ID agrees across the code, schema, desktop entry,
metainfo, and icons:

```console
hatch test tests/unit/test_metadata.py -q
```

## Packaging

Cartapacio builds as a native Debian package for Ubuntu 26.04 and 26.10. The
package uses Ubuntu's Python and GI packages; it does not bundle a runtime or
create a private virtualenv.

Install the build prerequisites:

```console
sudo apt install debhelper dh-python pybuild-plugin-pyproject \
  python3 python3-hatchling python3-build xvfb
```

Run the local checks and build the package:

```console
hatch run ci
hatch run package
```

`hatch run package` writes the `.deb` and its build metadata to `dist/`.
Install it with apt and verify the command:

```console
sudo apt install ./dist/cartapacio_*_all.deb
cartapacio --version
```

The package installs the `cartapacio` command, desktop entry, AppStream
metadata, hicolor icons, and the GSettings schema in their standard system
locations.

## Release

- [Cartapacio 0.1.0 release notes](docs/developer/release-notes-0.1.0.md)
- [Signed-off release checklist](docs/developer/release-checklist.md)

The checklist records the HIG, accessibility, adaptive, feedback, dialog,
menu, writing, icon, packaging, and performance evidence, including explicit
waivers for manual screen-reader and OSK passes.

## Running

Launch the Adwaita shell from the repository root:

```console
hatch run python -m cartapacio
```

Use **Open Folder** or pass `--vault PATH` to load a Wiki Folder. Cartapacio
restores the last Wiki Folder, window size, maximized state, and appearance on
relaunch. To explore the bundled example instead, run `hatch run example`.

Options:

- `--vault PATH` — open a Wiki Folder.
- `--debug` — enable debug diagnostics.
- `--version` — print the application version and exit.
- `--help` — print usage and exit.

Close the window with `Ctrl+W` or quit the application with `Ctrl+Q`.

## License

`cartapacio` is distributed under the terms of the [MIT](https://spdx.org/licenses/MIT.html) license.
