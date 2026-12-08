# 📦 Packaging

:::{admonition} ⚡ TL;DR
Install the Debian build tools, run `hatch run package`, and validate the
resulting `.deb` with `apt`, `desktop-file-validate`, `appstreamcli`, and
`glib-compile-schemas`.
:::

## 🧰 Build prerequisites

```console
sudo apt install debhelper dh-python pybuild-plugin-pyproject \
  python3 python3-hatchling python3-build xvfb
```

## 🏗️ Build the package

```console
hatch run ci
hatch run package
```

The package is written to `dist/cartapacio_0.1.0_all.deb`. Install it with:

```console
sudo apt install ./dist/cartapacio_0.1.0_all.deb
cartapacio --version
```

:::{admonition} 💡 Tip
`hatch run package` removes the previous `dist/` directory first, so the file
you validate is the file from the latest build.
:::

## 📁 What the package installs

| Path | Content |
| --- | --- |
| `/usr/bin/cartapacio` | The command-line entry point |
| `/usr/lib/python3/dist-packages/cartapacio/` | The application package |
| `/usr/share/applications/` | The desktop entry |
| `/usr/share/metainfo/` | AppStream metadata |
| `/usr/share/icons/hicolor/` | Application icons |
| `/usr/share/glib-2.0/schemas/` | The GSettings schema |
| `/usr/share/doc/cartapacio/` | Changelog and copyright |

The package is `Architecture: all` and depends on Ubuntu's Python and GI
packages. It does not bundle a private runtime or virtualenv.

## ✅ Validate the package

```console
desktop-file-validate data/io.github.knkillname.Cartapacio.desktop
appstreamcli validate --no-net data/io.github.knkillname.Cartapacio.metainfo.xml
glib-compile-schemas --strict data
```

Extract the package and check the installed command when you need to verify the
artifact itself:

```console
dpkg-deb -x dist/cartapacio_0.1.0_all.deb /tmp/cartapacio-package
PYTHONPATH=/tmp/cartapacio-package/usr/lib/python3/dist-packages \
  /tmp/cartapacio-package/usr/bin/cartapacio --version
```

:::{admonition} ⚠️ Warning
The signed-off release checklist records a specific package checksum. Rebuilding
the package changes the artifact, so update the checklist and re-sign the
release rather than claiming the old checksum still applies.
:::

:::{admonition} 🔍 In detail
`debian/rules` pins `SOURCE_DATE_EPOCH` from the Debian changelog. Two
consecutive builds with the same inputs therefore produce the same checksum.
:::

:::{admonition} 📌 Remember
The Debian changelog, the application version, and the AppStream release entry
must all report `0.1.0`.
:::
