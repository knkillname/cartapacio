# 📓 Cartapacio

**A calm, local-first wiki for your Markdown notes.** ✨

Cartapacio turns a folder of plain `.md` files into a linked notebook you can
browse, search, and edit — no database, account, or lock-in. It is a native
GNOME app, so your notes stay readable even when Cartapacio is not open.

## 🚀 Get it

**🐍 From PyPI:**

```console
pip install cartapacio
```

**🐧 Ubuntu / Debian:** the [installation guide](docs/user/installation.md)
covers building and installing the native package.

**🛠️ From a development checkout:**

```console
hatch run python -m cartapacio
```

Cartapacio uses the GTK 4, libadwaita, GtkSourceView 5, WebKitGTK 6.0, and
libspelling libraries from your system. The installation guide lists the exact
packages.

## 🧭 Open your first wiki

1. 📁 Make a folder for your notes, or use one you already have:

   ```console
   mkdir ~/Notes
   ```

2. 🚀 Launch Cartapacio with that folder:

   ```console
   cartapacio --vault ~/Notes
   ```

   You can also run `cartapacio` and choose **Open Folder**.

3. ✍️ Create a page, start writing, and turn **Edit** off to see the preview.
   Cartapacio saves as you type.

4. 🦸 Want a tour? The bundled **Don Quixote** wiki is a complete 22-page
   example. Take the [guided tour](examples/README.md) or run it from a
   checkout with `hatch run example`.

## ✨ What you can do

- 🗂️ Browse sections, pages, child pages, and attachments in one sidebar.
- 🔗 Follow links inside the app; a missing page is created in one click.
- 🕸️ See **What Links Here**, **Wanted pages**, and orphaned pages.
- 🔎 Search titles, bodies, descriptions, categories, and tags.
- 🧮 Write equations with `$E = mc^2$`, `$$...$$`, or a `math` fence.
- 🧜 Add Mermaid diagrams that expand into a resizable, zoomable viewer.
- 🪧 Generate a contents list with `toc: true` in front matter.
- 🏷️ Add descriptions, categories, tags, aliases, and redirects.
- 🔀 Rename or move pages and let Cartapacio update the links for you.
- 🧭 Open **Special Pages** for All, Categories, Wanted, Orphaned, and Random.
- 🌗 Switch between light, dark, and high-contrast appearances.
- 🔒 Read safely: the preview cannot run scripts or load remote resources.

## 📚 Learn more

| | |
| --- | --- |
| 📚 [Documentation home](docs/index.md) | The full documentation site |
| 👤 [User guide](docs/user/index.md) | Install, browse, edit, search, and use the extras |
| 🚀 [Installation](docs/user/installation.md) | Native package, dependencies, and launch |
| 🧭 [Usage](docs/user/usage.md) | Everyday actions and the wiki model |
| 🦸 [Don Quixote example](examples/README.md) | A guided tour of a real Wiki Folder |
| 🛠️ [Developer guide](docs/developer/index.md) | Architecture, plugins, and contribution tasks |
| 🎉 [Release notes](docs/developer/release-notes-0.1.0.md) · ✅ [Release checklist](docs/developer/release-checklist.md) | What shipped and how releases are verified |
| 📝 [Changelog](CHANGELOG.md) | What changed in each release |

## 📌 Good to know

Cartapacio writes directly to the files you open. Keep backups or use version
control for important notes. The preview is deliberately not a web browser: it
renders Markdown and inert HTML, but it does not execute page scripts or fetch
remote resources.

Cartapacio is distributed under the [MIT](https://spdx.org/licenses/MIT.html)
license. 💚
