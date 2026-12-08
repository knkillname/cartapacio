# 🧭 Special pages internals

:::{admonition} ⚡ TL;DR
`SpecialPages` is a GTK-free snapshot over supported pages, `LinkGraph`, and
`CategoryIndex`. `SpecialPagesDialog` renders five views and supports empty,
loading, and stale states. The window owns the actions, shortcuts, and refresh
callback.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `SpecialPages` | All pages, categories, wanted, orphaned, and random selection |
| `SpecialPagesDialog` | View selector, lists, counts, stale banner, refresh |
| `CartapacioWindow` | Snapshot building, actions, shortcuts, stale marking |

The snapshot module does not import GTK.

## 🧮 Snapshot rules

`SpecialPages` receives the supported page list, the link graph, and the
category index. It filters pages to `page.is_supported`, then exposes:

- `all_pages`: supported pages in slug order,
- `categories`: the category index groups unchanged,
- `wanted_pages`: graph entries whose sources include at least one supported
  page, with unsupported sources removed,
- `orphaned_pages`: graph orphans intersected with the supported pages,
- `random_page(chooser)`: one supported page or none.

The default random chooser is `secrets.choice`. Tests inject a chooser so the
result is deterministic. Ignored Markdown files never enter the snapshot, so
they can never be chosen.

## 🖥️ Dialog structure

The dialog has one `Gtk.DropDown` whose labels carry counts and one `Gtk.Stack`.
Each list view owns a small list/empty stack. Page and category rows use
`Adw.ActionRow`'s `activated` signal, so pointer activation and programmatic
activation behave the same. Activating a page closes the dialog and calls
`CartapacioWindow.open_key`; activating a category opens the existing category
browser.

Wanted rows become activatable when the dialog receives an `on_wanted(path)`
callback. Activating one calls the window's shared missing-target creation path,
which validates the path, creates the page, rescans the vault, and opens the
result in Edit. Because the rescan resets vault-bound dialogs, the Special pages
surface closes as the new page opens; reopening it rebuilds the list. Without a
callback, wanted rows stay inert, which keeps the dialog usable in isolation.

The Random view is an `Adw.StatusPage` with **Open Page** and **Pick Another**
buttons. The window also exposes `win.random-page` for a direct shortcut.

## 🔄 Stale and loading states

`_after_autosave_saved` and `_reload_current_page` update the graph, navigation,
and category indexes. When the dialog is open they call `mark_stale()`.

Refreshing:

1. shows the `loading` stack child,
2. schedules `_apply_refresh` with `GLib.idle_add`,
3. rebuilds the snapshot from the current indexes,
4. rebuilds every view, updates counts, and hides the banner.

A vault load closes the dialog because its snapshot belongs to the previous
vault.

## ⌨️ Actions and shortcuts

| Action | Accelerator | Effect |
| --- | --- | --- |
| `win.special-pages` | `<Control><Shift>p` | Open the dialog |
| `win.random-page` | `<Control><Shift>r` | Open a random supported page |

Both appear in the keyboard shortcuts dialog under Navigation.

## 🧪 Tests

```console
hatch test -- tests/unit/test_special_pages.py
hatch test -- tests/ui/test_special_pages.py
```

The unit tests cover supported-only filtering, ignored files, wanted sources,
orphans, empty vaults, and deterministic random selection. The UI tests cover
counts, view labels, navigation, category delegation, wanted-page creation,
empty states, shortcuts, shortcut registration, vault-write boundaries, stale
marking, and refresh.
