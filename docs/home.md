---
mime: application/x-cartapacio-note
title: Documentation
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-30T00:00:00+00:00
tags:
  - documentation
  - index
---

# Documentation

Welcome to **Cartapacio** — a calm, personal desktop wiki for your Markdown pages, built with Electron, Vue 3, and TypeScript for Ubuntu 26.04 with a GNOME HIG / Adwaita-inspired interface.

Cartapacio treats an ordinary folder on your disk as your personal desktop wiki. There is no database, no proprietary format, and no manifest file: your pages are plain UTF-8 `.md` files you can read, sync, version, and edit with any other tool. Cartapacio simply gives them a thoughtful desktop home for linked pages, backlinks, search, and focused reading.

This `docs/` folder is itself a Cartapacio wiki: open it in Cartapacio to browse these pages, or read them on GitHub.

## Start here

- [Installation](installation.md) — install a release, configure the installer, or run from source.
- [User Guide](user-guide.md) — read, edit, organize, link, manage resources, and customize notebooks.
- [MCP Server and DeepSeek Harness](user-guide/mcp.md) — connect the local stdio MCP server to DeepSeek Harness or another MCP client in one command or one prompt.
- [Note Format](note-format.md) — YAML front matter, managed fields, tags, and Markdown rules.
- [Development](development.md) — TypeScript architecture, platform support, verification, TSDoc, and contributor workflows.
- [Collaborating](collaborating.md) — contribution expectations and license information.

## Highlights

- **Plain-folder personal wiki** — open any folder and browse its pages and subpages in a nested sidebar tree.
- **Read-first Markdown pages** — open pages as rendered Markdown documents with enabled optional capabilities and switch to Edit mode to edit raw Markdown with YAML front matter.
- **Page management** — create, rename inline, move, and delete pages with their complete bundles of subpages and assets, explicit saving, undo, and inline validation, in folder notebooks or live-editable single-file `.zip` notebooks.
- **Single-file `.zip` notebooks** — open or create a standard ZIP notebook with a HIG folder/ZIP chooser, Zip64 support, strict archive validation, atomic full-archive commits, cooperative writer locking, strict external-change conflicts, hidden per-notebook Trash, and temporary resource extraction cleanup; folder notebooks remain supported unchanged, and the local stdio MCP server can authorize folder or `.zip` notebook roots with coordinated locking and strict conflict handling.
- **Page metadata** — edit page tags and inspect capability-enabled page information in the Properties dialog while managed timestamps and unknown YAML stay safe.
- **Pending tasks** — with Tasks Explorer enabled in Notebook Settings, see every open `- [ ]` task across the notebook and mark it done from one place.
- **Journal** — jump to today's entry or pick a date; entries are stored as normal pages under `Journal/YYYY/MM/`.
- **Internal links and resources** — follow relative `.md` links, open missing links and pending pages as drafts, render supported images inline, browse page assets in Resources mode, and keep asset and page paths updated when pages or assets are renamed or moved.
- **Optional Markdown capabilities and shell plugins** — a right-hand table of contents side panel, Tables, bundled KaTeX LaTeX math, offline Mermaid diagrams, GitHub Markdown (alerts, footnotes, strikethrough, autolinks, safe HTML, and offline emoji), page information in Properties, Journal, and Productivity are enabled by default, while Tasks Explorer and Breadcrumbs are disabled by default; all can be overridden per notebook or in Preferences from generated controls without changing note files.
- **Direct GitHub packages** — Ubuntu 26.04 Debian packages, downloadable Fedora-compatible RPM packages, ad-hoc signed macOS arm64/x64 ZIPs (not notarized), and an unsigned portable Windows x64 ZIP with checksums, installed directly from GitHub Releases without third-party repositories or stores, alongside checksum-verified Linux, macOS, and Windows installers.
- **Multilingual experience** — complete interface and installer catalogs for Spanish, French, German, Brazilian Portuguese, and Italian alongside the English source, with localized desktop metadata, locale-aware dates and file sizes, and English fallback.
- **GNOME-inspired desktop experience** — Adwaita-inspired CSS design tokens, accessible Vue controls, light/dark and high-contrast support, keyboard shortcuts, and native folder/file dialogs.

Cartapacio runs natively on Ubuntu 26.04 and offers direct-download macOS (ad-hoc signed, not notarized) and Windows x64 (unsigned) portable applications with one-line installer/updaters and documented Gatekeeper/SmartScreen approval steps. Future browser and Android adapters are planned as degraded-capability ports behind the isomorphic TypeScript core rather than alternative application backends.
