---
mime: application/x-cartapacio-note
title: Notebooks
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-29T11:05:00+00:00
tags:
  - documentation
  - user-guide
---

# Notebooks

- Open an existing folder with **Open Notebook…** (`Ctrl+O`) or create a new one with **New Notebook…**. A new notebook must not already contain visible pages.
- When a notebook opens—including a new notebook or the restored last notebook—Cartapacio opens its configured `initial_page` when it names a readable marker-valid page or pending page directory; otherwise it opens its initial namesake page: the top-level page matching the notebook folder name (or its slugified page name). A marker-valid `.md` page opens in Read view and a pending directory-backed page opens as an Edit draft without creating a file. If no matching page exists, Cartapacio creates a new top-level page titled with the notebook folder name, including its leading level-one heading and `mime` marker, and opens it in Edit view with the title field focused. A malformed or non-note namesake path is never overwritten or duplicated: creation fails with a toast and the normal selection or empty-notebook placeholder remains available.
- Only non-hidden `.md` files whose YAML front matter carries `mime: application/x-cartapacio-note` define pages. A page `Projects` stores its content in `Projects.md` beside a `Projects/` bundle folder holding its subpages and assets; a subpage `Plan` inside it stores `Projects/Plan.md` and optional `Projects/Plan/`. Intermediate directories containing descendant pages without a sibling `.md` file appear as pending pages, while asset-only folders without pages are transparent inside bundles and unmanaged at the notebook root. Hidden entries, symlinks, non-note Markdown, other files outside bundles, and configured ignored folders with their sibling page content, assets, and subtrees are excluded.
- Use the content header search button or `Ctrl+F` to open the HIG search bar below the header and search all pages in the active notebook from any view. Results appear incrementally in the content view and exclude ignored folders, hidden entries, symlinks, assets, unmanaged files, non-notes, and other notebooks; see [Search](search.md).
- Every sidebar row is an activatable page with the same page iconography and indentation for subpages, including pending pages; asset-only folders and unmanaged files never appear in the sidebar. Pages with subpages show a disclosure control before the page icon: branches start expanded, and activating the control collapses or expands all descendant rows while leaving the page row itself selectable and activatable for its own content. Leaf pages have no disclosure control. Existing marker-valid pages open in the rendered Read view; selecting a pending page opens an empty draft in Edit view without creating a file.
- Page modify rules use explicit saving: a modified page is written only on Done, `Ctrl+S`, navigation, window close, or quit, while leaving an unmodified page or draft writes nothing. Files outside page bundles remain unmanaged and untouched.
- Collapse state is session-only for the active notebook: it survives sidebar refreshes from navigation, saving, and page-management updates, resets when switching or closing notebooks, and is never written to notebook files or preferences. Opening a descendant page from a link, history entry, task, move, rename, or Properties entry automatically expands its collapsed ancestors so the active row is visible and selected. Every disclosure control has a page-specific accessible name and tooltip with its expanded or collapsed state, shows directional icons, and can be operated by pointer or keyboard without opening or switching the page.
- Cartapacio remembers the last notebook, window size, maximized state, the Contents side panel visibility (`toc_open`, default visible), a bounded list of up to eight recent notebooks, and the last opened page per notebook in app-wide state. State lives under `$XDG_STATE_HOME/cartapacio/state.conf` (or `$HOME/.local/state/cartapacio/state.conf`), never inside the notebook; existing version-1 state migrates to version 2 without losing geometry, last notebook, maximized state, or Contents visibility. Toggling the Contents header control or pressing `F9` updates `toc_open` immediately, and the preference applies across every notebook. If the remembered notebook folder is missing or unreadable at startup, Cartapacio shows the no-notebook placeholder with a brief localized toast and leaves the notebook folder untouched.
- The main menu exposes one **Recent Notebooks…** item instead of an inline list or nested submenu. It deliberately opens a parented modal picker with a HIG boxed list of recent notebooks newest first showing folder name and path with a trailing arrow, initial focus, and `Esc`/**Close**; selecting a row opens that notebook through the normal open path. Unavailable folders are pruned safely with concise feedback while keeping the current notebook usable. When a notebook opens, Cartapacio restores its remembered last page if it still exists as a marker-valid page or pending page and is not ignored or hidden; otherwise it falls back to the configured initial-page flow without creating unintended files.
- Cartapacio accepts an optional notebook folder path on the command line, for example `cartapacio /path/to/notebook`, and through the desktop entry's `%f` argument and `inode/directory` MIME association for **Open With** launches. Launching with a valid folder opens it as the active notebook after flushing pending edits; launching again while Cartapacio is running forwards the folder to the existing window through Electron's single-instance lock and `second-instance` event instead of opening a second window. Missing, non-folder, hidden, symlinked, or unreadable paths show a concise error and leave the previous notebook or placeholder usable, while launching with no path keeps the normal last-notebook restore behavior.
- The sidebar splits use adaptive, automatic widths without draggable dividers: the left sidebar collapses at or below `720sp`, while Contents switches to an overlay at or below `900sp` and the sidebar stays visible at medium widths between those thresholds. Both remain reachable from their header controls.
- Opening a notebook, refreshing it, and collecting pending tasks run as cancellable background work outside the UI loop (Electron utility-process/worker jobs and the host watcher/service) so the window stays responsive on large notebooks. The previous notebook snapshot or placeholder remains visible while work runs; a single accessible loading spinner appears in the content header only after a short grace period so fast scans do not flash, and refresh failures show a concise toast while keeping the previous usable notebook and open page. Repeated scans reuse a bounded process-local header/title cache keyed by page path, file size, and modification time without ever writing cache or index files into notebooks; external changes invalidate affected entries and superseded generations cannot overwrite newer state. When the watcher reports an overflow or error, or cannot deliver reliable events, the host schedules a coalesced full reconcile scan and applies only the latest generation without opening dialogs or overwriting dirty editor content.

## Notebook configuration

A notebook root may contain an optional `cartapacio.toml` file. It is plain TOML without a version field, never appears as a page, and is ignored by **New Notebook…** page checks. Opening an existing notebook without `cartapacio.toml` does not create one; the file is created or updated only when you explicitly change a setting.

```toml
# Optional initial page; .md is optional and paths stay inside the notebook.
initial_page = "home.md"

# Relative folders hidden from the notebook without deleting files.
ignored_folders = ["Archive", "Projects/Drafts"]

[journal]
folder = "Journal"

[page]
template = "Templates/Page.md"

[capabilities]
mermaid = false

[plugins]
tasks-explorer = true
productivity = false
journal = false
trash = false

[trash]
retention = "30d"
```

- **Initial page:** `initial_page` is a relative path inside the notebook, appending `.md` when omitted, to a marker-valid page or a pending page directory. If it is missing, unreadable, non-note, non-Markdown, escaping, or inside an ignored folder, a brief toast appears and the default namesake initial-page behavior is used without changing the configuration file or overwriting any file.
- **Ignored folders:** Each path in `ignored_folders` is a relative folder inside the notebook. The folder, its sibling page content file when present, and its entire subtree are excluded from page discovery, managed resource listings and explorers, the sidebar, searches, task aggregation, destination pickers, and internal links; links to them report a broken or missing target and the files remain untouched on disk. Unsafe, non-string, or conflicting entries are warned about and skipped.
- **Journal folder:** `[journal] folder` chooses the relative folder for new journal entries while keeping the `YYYY/MM/YYYY-MM-DD.md` layout and creating missing folders. New entries get the managed marker header; an existing path that is not a marker-valid note is rejected without overwriting. When absent or invalid it falls back to `Journal` with a warning.
- **Page template:** `[page] template` names a relative readable marker-valid Markdown page. Every newly created page—New Page, New Subpage, missing initial page, and journal creation—keeps its automatic level-one title heading and appends the template page's Markdown body after a blank line. Template front matter is not copied. If the template is missing, unreadable, non-note, or inside an ignored folder, the page is created with the heading only and a toast appears.
- **Capability and plugin overrides:** `[capabilities]` and `[plugins]` set boolean overrides keyed by registered identifiers. An explicit notebook value wins for that notebook only for capabilities and notebook-scoped shell plugins; settings not named inherit the global defaults. Global shell plugins such as **Breadcrumbs** are configured in **Preferences** for every notebook or none, so `[plugins]` entries naming them are ignored. Unknown identifiers are ignored, invalid non-boolean values warn and are ignored, and other valid settings still apply.
- **Trash retention:** `[trash] retention` accepts only `"1h"`, `"1d"`, `"3d"`, `"7d"`, `"14d"`, or `"30d"`; omitting the key disables automatic Trash emptying. Invalid values warn per key and fall back to off. Notebook Settings edits preserve comments, formatting, and unrelated keys; enabling the switch with no stored value writes `"30d"`, and disabling removes the key.

Configuration is validated per key. Malformed TOML or an unreadable file produces a toast and uses defaults for every setting; in valid TOML an invalid value ignores only that setting. Errors never block opening the notebook, and Cartapacio never modifies the file merely by reading it.

## Notebook Settings dialog

With a notebook open, choose **Notebook Settings** from the main menu. The modal dialog is keyboard accessible, dismissible with `Esc`, and provides unique access keys for its labelled buttons, choosers, switches, and fields (hold `Alt` to reveal the underlines; accessible names omit the mnemonic markers). Its generated **Plugins** group lists notebook-scoped shell plugins only; global shell plugins such as **Breadcrumbs** are configured in **Preferences**. Its labels follow GNOME HIG writing conventions using typographic apostrophes, ellipses only on actions that need further input (`Choose…`, `Add…`), and no trailing periods on headings, descriptions, or single-sentence messages. It shows the journal-folder chooser, page-template chooser with **Clear**, the ignored-folder list with **Add…** and **Remove** actions, and generated capability and plugin rows. Folder and page choices stay inside the notebook and filter out escaping or conflicting selections.

Every dialog change saves immediately to `cartapacio.toml` while preserving comments, formatting, unknown keys, and unrelated settings, then applies live to the open notebook: capability and plugin changes refresh the Read view and shell surfaces, enabling **Tasks Explorer** restores the header toggle and disabling it leaves the Tasks view, disabling **Journal** hides its menu items, shortcut, and sidebar calendar toggle and restores the page tree if the calendar was displayed, disabling **Productivity** hides its menu/header entries and shortcut and leaves its view, disabling **Trash** hides its menu item, dialog, and retention controls while preserving existing hidden Trash entries, global shell plugins such as **Breadcrumbs** are configured app-wide in **Preferences** rather than as notebook overrides, and ignored-folder changes rescan the sidebar and tasks and close the open page if it becomes ignored. Changing the journal folder refreshes calendar marks when visible. A failed write shows a toast and keeps the previous file and effective settings.

Capability and plugin rows show the effective state, `Use Global Default` appears only for an active notebook override, and activating it removes that override so the row inherits the global default again. The first change to an existing notebook without `cartapacio.toml` creates the file without overwriting existing manual configuration.

Creating a new notebook with **New Notebook…** writes a default `cartapacio.toml` with explicit `[journal] folder = "Journal"` and empty `ignored_folders`, plus commented examples for optional paths and inherited capability/plugin overrides; capability and plugin values are not pinned. Existing configuration is preserved, and a creation failure leaves no partial configuration file, shows a brief toast, and still opens the notebook.

See also: [Reading and Editing Pages](reading-and-editing.md), [Search](search.md), [Managing Pages](managing-pages.md), [Journal](journal.md), and [Preferences, Capabilities, and Plugins](preferences-and-plugins.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
