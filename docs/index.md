# 📚 Cartapacio Documentation

:::{admonition} ⚡ TL;DR
:class: tip
Cartapacio is a local-first Markdown wiki for GNOME. Open a Wiki Folder, browse
its pages and sections, preview clean Markdown, edit with autosave, and search
without leaving the application.
:::

## 🚀 Start here

| I want to… | Go to |
| --- | --- |
| Install and open Cartapacio | [👤 User guide](user/index.md) |
| Work on the application | [🛠️ Developer guide](developer/index.md) |
| See what changed | [📝 Changelog](developer/changelog.md) |

## 🧭 Choose your path

- **👤 User guide** — install the native package, browse and edit pages, and
  understand the preview security model.
- **🛠️ Developer guide** — set up the environment, run checks and performance
  tests, build the Debian package, and maintain the documentation.
- **📝 Changelog** — release history written for end users.

## ✨ What Cartapacio does

| Feature | What you get |
| --- | --- |
| 📖 Read | A clean preview with CommonMark, tables, task lists, and code blocks |
| ✍️ Edit | Syntax highlighting, autosave, and recovery when a save fails |
| 🗂️ Organize | Sections, pages, child pages, attachments, and link rewriting |
| 🔎 Search | Title and body search from the header, backed by a local index |
| 🔒 Stay safe | Scripts and remote resources are blocked in the preview |
| 🎨 Fit in | Light, dark, and high-contrast Adwaita themes with keyboard access |

## 📸 A look at the application

:::{figure} ../data/screenshots/cartapacio-main.png
:alt: Cartapacio showing a wiki page in the preview
:width: 100%

Reading a Wiki Folder in the preview.
:::

:::{figure} ../data/screenshots/cartapacio-editor.png
:alt: Cartapacio editing Markdown with syntax highlighting
:width: 100%

Editing a page with autosave and syntax highlighting.
:::

## 🗺️ Documentation map

```{mermaid}
flowchart LR
  Home["📚 Documentation"] --> User["👤 User guide"]
  Home --> Developer["🛠️ Developer guide"]
  User --> Install["🚀 Installation"]
  User --> Usage["🧭 Usage"]
  User --> Security["🔒 Preview security"]
  Developer --> Setup["🛠️ Development"]
  Developer --> Verify["🧪 Verification"]
  Developer --> Package["📦 Packaging"]
  Developer --> Maintain["🔄 Maintenance"]
  Developer --> Release["🎉 Release notes"]
  Developer --> Checklist["✅ Release checklist"]
  Developer --> Changelog["📝 Changelog"]
```

:::{admonition} 📌 Remember
:class: important
Every heading in this site starts with an emoji, and the user guide explains
the application while the developer guide explains how to build and maintain it.
:::

## 📚 Contents

```{toctree}
:maxdepth: 1
user/index
developer/index
```
