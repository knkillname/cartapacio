# cartapacio

[![PyPI - Version](https://img.shields.io/pypi/v/cartapacio.svg)](https://pypi.org/project/cartapacio)
[![PyPI - Python Version](https://img.shields.io/pypi/pyversions/cartapacio.svg)](https://pypi.org/project/cartapacio)

-----

## Table of Contents

- [Installation](#installation)
- [Development](#development)
- [Running](#running)
- [License](#license)

## Installation

```console
pip install cartapacio
```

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
sudo apt install python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-gtksource-5 gir1.2-webkit-6.0 gir1.2-spelling-1
```

Run the checks from the repository root:

```console
hatch check
hatch check --fix
hatch test --cover
```

- `hatch check` runs Ruff and Pyrefly.
- `hatch check --fix` applies lint and formatting fixes.
- `hatch test --cover` runs the test suite and enforces the 90% coverage gate on the `cartapacio` source package.

Verify that Hatch can see the host GTK stack:

```console
hatch run python -c "from cartapacio.bindings import Adw, Gtk; print(Gtk.get_major_version(), Adw.get_major_version())"
```

Verify the editor, preview, and spelling libraries:

```console
hatch run python -c "import gi; gi.require_version('GtkSource', '5'); gi.require_version('WebKit', '6.0'); gi.require_version('Spelling', '1'); from gi.repository import GtkSource, Spelling, WebKit; print(GtkSource.get_major_version(), gi.get_required_version('WebKit'), hasattr(Spelling, 'Checker'))"
```

It prints `5 6.0 True` when the native stack is complete.

## Running

Launch the Adwaita shell from the repository root:

```console
hatch run python -m cartapacio
```

The window currently shows the welcome placeholder; vault loading and page
browsing arrive in later changes.

Options:

- `--vault PATH` — record a Wiki Folder to open.
- `--debug` — enable debug diagnostics.
- `--version` — print the application version and exit.
- `--help` — print usage and exit.

Close the window with `Ctrl+W` or quit the application with `Ctrl+Q`.

## License

`cartapacio` is distributed under the terms of the [MIT](https://spdx.org/licenses/MIT.html) license.
