# 🎉 Cartapacio 0.1.0

:::{admonition} ⚡ TL;DR
Cartapacio 0.1.0 is the first signed-off preview release, delivered as a native
Debian package for reading, editing, searching, and organizing a local Markdown
wiki.
:::

Cartapacio is a local-first Markdown wiki for GNOME. Version 0.1.0 is the first
signed-off preview release, delivered as a native Debian package.

## ✨ Highlights

- Browse a Wiki Folder as a section and page tree, with breadcrumbs and history.
- Read pages in a sandboxed WebKitGTK preview with CommonMark, GFM tables,
  task lists, and fenced code.
- Edit Markdown with syntax highlighting, autosave, save-failure recovery, and
  external-change conflict handling.
- Create, rename, move, and delete pages and sections, with link rewriting and
  session-scoped undo.
- Attach files to a page namespace and link them from Markdown.
- Search page titles and bodies with a disposable SQLite FTS5 index.
- Keyboard accelerators, adaptive layout, light/dark/high-contrast themes, and
  a focused GNOME/Adwaita interface.

## 📦 Install

```console
sudo apt install ./dist/cartapacio_0.1.0_all.deb
cartapacio --version
```

The package depends on Ubuntu's Python and GI packages. It does not bundle a
runtime or create a private virtualenv.

## 🔒 Preview security model

- JavaScript and JavaScript markup are disabled in the WebView.
- The content security policy (`Content-Security-Policy`) uses
  `default-src 'none'`, allows only local `file:` and `data:` images, and blocks
  remote scripts, styles, fonts, forms, and navigation.
- Raw HTML is rendered as markup but cannot execute scripts because the WebView
  and the CSP forbid it.
- External HTTP, HTTPS, and mail links are handed to the default application
  rather than followed inside the preview.
- Pages with a newer schema version remain readable but open read-only.

## ⚠️ Known limitations

- 0.1.0 is English-only; gettext translation infrastructure is not included.
- There is no synchronization, multi-user collaboration, account system, or
  encryption.
- Undo is session-scoped and available only while the completion toast is
  visible. Delete undo uses a local backup rather than platform trash restore.
- The preview is the only renderer; there is no export to HTML, PDF, or another
  format.
- Native packaging targets Debian-based systems. Flatpak and Snap packaging are
  not provided in this release.
- Screen-reader and on-screen-keyboard manual passes are waived for this
  environment; keyboard and accessible-label coverage is automated.

## 🧪 Verification

- `hatch check`
- `hatch test --cover`
- `hatch run ci`
- `hatch run perf`
- `hatch run package`
- `desktop-file-validate data/io.github.knkillname.Cartapacio.desktop`
- `appstreamcli validate --no-net data/io.github.knkillname.Cartapacio.metainfo.xml`
- `openspec validate --specs`

See the [release checklist](release-checklist.md) for the signed-off evidence
and package checksum.
