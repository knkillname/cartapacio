# 🛠️ Development

:::{admonition} ⚡ TL;DR
Use Hatch 1.18 or newer with Python 3.13 or newer, install the host GTK stack,
and run the application from the repository root with
`hatch run python -m cartapacio`.
:::

## 🧰 Requirements

| Requirement | Details |
| --- | --- |
| Hatch | 1.18 or newer |
| Python | 3.13 or newer |
| GTK stack | PyGObject, GTK 4, libadwaita, GtkSourceView 5, WebKitGTK 6.0, libspelling |
| Host tools | `glib-compile-schemas`, `desktop-file-validate`, `appstreamcli` |

On Debian and Ubuntu, install the host packages:

```console
sudo apt install python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 \
  gir1.2-gtksource-5 gir1.2-webkit-6.0 gir1.2-spelling-1 \
  libglib2.0-bin desktop-file-utils appstream xvfb
```

:::{admonition} 💡 Tip
Hatch points `GSETTINGS_SCHEMA_DIR` at `data/`, so the development build finds
the schema without a system installation.
:::

## 🚀 Set up the application

Verify that Hatch can see the GTK stack:

```console
hatch run python -c "from cartapacio.bindings import Adw, Gtk; print(Gtk.get_major_version(), Adw.get_major_version())"
```

Compile the GSettings schema and launch the application:

```console
hatch run schemas
hatch run python -m cartapacio
```

## ⚙️ Hatch tasks

| Task | What it does |
| --- | --- |
| `hatch run cartapacio` | Runs the application module |
| `hatch check` | Runs Ruff and Pyrefly |
| `hatch run oo` | Checks the object-oriented module conventions and module names |
| `hatch test --cover` | Runs the tests and the coverage gate |
| `hatch run ci` | Runs checks, tests, and the documentation build |
| `hatch run docs` | Builds the Sphinx site with warnings as errors |
| `hatch run docs:serve` | Builds the site and serves it at `http://127.0.0.1:8000` |
| `hatch run perf` | Runs the performance budgets |
| `hatch run package` | Builds the Debian package |
| `hatch run schemas` | Compiles the GSettings schema |
| `hatch run fixture` | Refreshes `/tmp/cartapacio-test` from the basic fixture |
| `hatch run example` | Opens a disposable Don Quixote example |

## 🐞 Debug commands

| Command | What it shows |
| --- | --- |
| `python -m cartapacio.debug scan --vault PATH` | Sections, pages, assets, ignored files, and collisions |
| `python -m cartapacio.debug links --vault PATH` | Resolved, external, broken, and unmanaged links |
| `python -m cartapacio.debug graph --vault PATH` | Backlinks with context, wanted paths, and orphaned pages |
| `python -m cartapacio.debug aliases --vault PATH` | Alias targets, collisions, redirects, and redirect problems |
| `python -m cartapacio.debug search --vault PATH --query WORD` | Search results from the disposable index |

Example:

```console
hatch run python -m cartapacio.debug scan --vault tests/fixtures/vaults/basic
```

## 🧪 Test fixtures

The checked-in fixtures live at `tests/fixtures/vaults/basic` and
`tests/fixtures/vaults/links`. They use fixed timestamps and cover valid pages,
sections, page namespaces, attachments, invalid files, Unicode names, leading
digits, case variants, and Markdown link forms.

:::{admonition} ⚠️ Warning
The case-variant fixture expects a case-sensitive filesystem. Do not use it to
judge behavior on a case-insensitive disk.
:::

:::{admonition} 🔍 In detail
`hatch run fixture` replaces `/tmp/cartapacio-test` with a fresh copy of the
basic fixture. Use it for manual recipes; it never modifies the checked-in
fixture.
:::

:::{admonition} 📌 Remember
Run commands from the repository root. Hatch resolves the project paths, the
schema directory, and the editable package from there.
:::
