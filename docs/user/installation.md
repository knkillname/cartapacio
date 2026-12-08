# 🚀 Installation

:::{admonition} ⚡ TL;DR
Install the native `.deb` on Ubuntu or a Debian-based system, then launch
Cartapacio from the app grid or with the `cartapacio` command.
:::

## 📦 Install the native package

| Requirement | Details |
| --- | --- |
| Operating system | Ubuntu 26.04 or 26.10, or a compatible Debian-based system |
| Python and GNOME libraries | Installed automatically as package dependencies |
| Wiki Folder | Any folder of Markdown pages you can read and write |

Build the package from a checkout, then install it:

```console
hatch run package
sudo apt install ./dist/cartapacio_0.1.0_all.deb
cartapacio --version
```

:::{admonition} 💡 Tip
`apt` resolves the Python, GTK, libadwaita, GtkSourceView, WebKitGTK, and
spelling packages for you. Cartapacio does not bundle its own Python runtime.
:::

## 🖥️ Launch Cartapacio

1. Open the app grid and choose **Cartapacio**, or run `cartapacio` in a
   terminal.
2. Choose **Open Folder** and select a Wiki Folder, or start with
   `cartapacio --vault PATH`.
3. Select a page in the sidebar to read it.
4. Switch to edit mode when you want to change the page.

:::{warning}
Cartapacio writes directly to the files you open. Keep backups or use a version
control system for important notes.
:::

## 🧰 Command-line options

| Option | What it does |
| --- | --- |
| `--vault PATH` | Opens a Wiki Folder immediately |
| `--debug` | Enables debug diagnostics |
| `--version` | Prints the application version and exits |
| `--help` | Prints usage and exits |

## 🛠️ Run from a development checkout

Use this path when you want to work on Cartapacio itself. Install
[Hatch](https://hatch.pypa.io/) and the host GTK stack first:

```console
sudo apt install python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 \
  gir1.2-gtksource-5 gir1.2-webkit-6.0 gir1.2-spelling-1 \
  libglib2.0-bin desktop-file-utils appstream xvfb
```

Then run the application from the repository root:

```console
hatch run python -m cartapacio
```

:::{admonition} 🔍 In detail
The `hatch run example` task copies the Don Quixote example to
`/tmp/cartapacio-example` and opens that copy. Use it to experiment without
changing the checked-in files; run it again to reset the example.
:::

:::{admonition} 📌 Remember
The native package and the development checkout use the same Ubuntu Python and
GNOME libraries. There is no separate runtime to manage.
:::
