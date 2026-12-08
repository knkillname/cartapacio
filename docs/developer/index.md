# 🛠️ Developer Guide

:::{admonition} ⚡ TL;DR
This guide covers the development environment, checks and performance budgets,
the Debian package, and the maintenance rhythm for the documentation and
changelog.
:::

## 🧱 Architecture at a glance

```{mermaid}
flowchart TD
  UI["🖥️ GTK 4 / libadwaita UI"] --> App["⚙️ Application services"]
  App --> Domain["🧠 Domain model"]
  App --> Ports["🔌 Repository and service ports"]
  Infra["📁 Infrastructure adapters"] --> Ports
  Infra --> Files["📄 Markdown files"]
  Infra --> Search["🔎 SQLite search index"]
  Infra --> Watch["👀 Gio file watcher"]
```

| Layer | Responsibility |
| --- | --- |
| 🖥️ UI | Windows, editor, preview, dialogs, and actions |
| ⚙️ Application | Page lifecycle, vault operations, and undo |
| 🧠 Domain | Pages, slugs, links, and vault rules |
| 📁 Infrastructure | Filesystem, Markdown scanning, SQLite search, and file watching |

## 🧭 What is in this guide

| Page | What it covers |
| --- | --- |
| [🛠️ Development](development.md) | Environment, Hatch tasks, debugging, fixtures |
| [✏️ Editor](editor.md) | Edit sessions, autosave, and Discard |
| [🧩 Plugin kernel](plugins.md) | Contribution kinds, ordering, diagnostics, and security |
| [⚙️ Vault settings](vault-settings.md) | Settings file, loader, and precedence |
| [🧮 Equations](equations.md) | Converter, supported subset, and adapters |
| [🧜 Mermaid](mermaid.md) | Bundled engine, widget fence, and security |
| [🪧 Table of contents](table-of-contents.md) | Anchors, document decorators, and accessibility |
| [🧱 Widget runtime](widgets.md) | Sandbox, inline preview, viewer, themes, and fallback |
| [🕸️ Link graph](link-graph.md) | Backlinks, wanted paths, orphans, and refresh |
| [🗂️ Page metadata](page-metadata.md) | Registry, validation, outline, search, and dialog |
| [🔀 Aliases and redirects](aliases-and-redirects.md) | Alias keys, redirect chains, collisions, and diagnostics |
| [🏷️ Categories](categories.md) | Grouping, stable spelling, chips, browser, and search filter |
| [🧭 Special pages](special-pages.md) | Snapshot, discovery views, random selection, and stale refresh |
| [🔌 Local plugins](local-plugins.md) | Manifest, capabilities, consent, lifecycle, and API policy |
| [🧪 Verification](verification.md) | Checks, tests, coverage, end-to-end, performance |
| [📦 Packaging](packaging.md) | Debian build, installed files, validation |
| [🔄 Maintenance](maintaining.md) | Apply/archive rhythm and changelog style |
| [🎉 Release notes](release-notes-0.1.0.md) | What shipped in 0.1.0 |
| [✅ Release checklist](release-checklist.md) | Signed-off release evidence |
| [📝 Changelog](changelog.md) | Release history for end users |

## 📚 Contents

```{toctree}
:maxdepth: 2
development
editor
plugins
vault-settings
equations
mermaid
table-of-contents
widgets
link-graph
page-metadata
aliases-and-redirects
categories
special-pages
local-plugins
verification
packaging
maintaining
release-notes-0.1.0
release-checklist
changelog
```
