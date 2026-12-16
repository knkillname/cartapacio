---
title: Notebooks
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T05:32:43+00:00
tags:
  - documentation
  - user-guide
---

# Notebooks

- Open an existing folder with **Open Notebook…** (`Ctrl+O`) or create a new one with **New Notebook…**. A new notebook must not already contain pages.
- When a notebook opens—including a new notebook or the restored last notebook—Cartapacio opens its initial namesake page: the top-level page matching the notebook folder name (or its slugified page name). If that page exists with a `.md` file, it opens in Read view; if it is a directory-backed implicit page, it opens as an Edit draft without creating a file. If no matching page exists, Cartapacio creates a new top-level page titled with the notebook folder name, including its leading level-one heading, and opens it in Edit view with the title field focused. If creation fails, a toast appears and the normal selection or empty-notebook placeholder remains available.
- Non-hidden folders and `.md` files form one unified page tree. A page `Projects` stores its content in `Projects.md` beside a `Projects/` folder holding its subpages; a folder without a sibling `.md` file is an implicit directory-backed page. Hidden entries, symlinks, and other files are ignored.
- Every sidebar row is an activatable page with the same page iconography and indentation for subpages. Existing pages open in the rendered Read view; selecting a directory-backed implicit page opens an empty draft in Edit view.
- Cartapacio remembers the last notebook and restores window size and maximized state. State lives under `$XDG_STATE_HOME/cartapacio/state.conf` (or `$HOME/.local/state/cartapacio/state.conf`), never inside the notebook.
- At narrow widths the sidebar collapses and remains reachable from the header bar.

## Notebook configuration

A notebook root may contain an optional `cartapacio.toml` file. It is plain TOML, never appears as a page, and is ignored by **New Notebook…** page checks. Configure the page opened when the notebook starts with a relative path inside the notebook; the `.md` extension is optional:

```toml
# Open this page first when the notebook starts.
initial_page = "home.md"
```

Nested page paths such as `"Projects/Inicio"` are supported; the path must stay inside the notebook and resolve to a Markdown page. Unknown keys are ignored. If `initial_page` is missing, or `cartapacio.toml` is absent, Cartapacio keeps the default namesake initial-page behavior. If the configured page does not exist or cannot be read, or the configuration is malformed, a brief toast appears and the default behavior is used without modifying the file.

Creating a new notebook with **New Notebook…** writes a commented `cartapacio.toml` template into its root without overwriting an existing file. Opening an existing notebook without `cartapacio.toml` does not create one.

See also: [Reading and Editing Pages](reading-and-editing.md), [Managing Pages](managing-pages.md), and [Preferences, Capabilities, and Plugins](preferences-and-plugins.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
