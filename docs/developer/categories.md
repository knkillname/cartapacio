# 🏷️ Category internals

:::{admonition} ⚡ TL;DR
`CategoryIndex` groups pages by normalized category names and is GTK-free.
`CategoryChips` renders reusable chip buttons. `CategoryBrowserDialog` lists
categories and their pages. The window owns the index lifecycle and filters
search results client-side.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `Category` | Normalized key, display spelling, ordered pages, count |
| `CategoryIndex` | Claims, grouping, lookups, incremental updates |
| `CategoryChips` | Reusable clickable chip row |
| `CategoryBrowserDialog` | Category list and per-category page list |

The domain module does not import GTK.

## 🔑 Normalization and ordering

`CategoryIndex.normalize` collapses surrounding and repeated whitespace and
case-folds the result. Claims are stored as:

```text
normalized key -> page slug -> declared spelling
```

After every change the index rebuilds:

- the display spelling from the alphabetically first claiming slug,
- page tuples sorted by slug,
- the category list sorted by display name with a case-sensitive tie-break.

A category only exists when it has at least one page, so there is no
zero-count state to keep in sync. A page that repeats a category appears once.

## 🔄 Lifecycle

- `set_vault` builds `CategoryIndex` from the scanned pages.
- Autosave calls `update_page` and refreshes the search filter choices.
- External reload calls `update_page` before re-rendering.
- Moves and deletes rescan the vault through `set_vault`.
- Page Information and the preview read `for_page` when they render.

## 🎛️ Surfaces

- Page Information appends `CategoryChips` to the Categories row as a suffix.
  The joined subtitle remains for read-only text and accessibility.
- `PreviewView` appends a hidden footer after the widget host. `show_categories`
  fills the chips and hides the footer for an empty list.
- `CategoryBrowserDialog` takes a snapshot of the category list and an `open`
  callback. Row activation uses `Adw.ActionRow`'s `activated` signal, so both
  pointer clicks and programmatic activation work.
- The window action is `win.categories`; chips route through `_show_category`,
  which opens the browser already focused on one category.

## 🔎 Search filter

Search stays a disposable SQLite text index. The window caches the full result
tuple and the current normalized category key, then filters the cached results
client-side. Rebuilding the dropdown blocks its change signal and only
re-renders when the search surface is visible.

## 🧪 Tests

```console
hatch test -- tests/domain/test_categories.py
hatch test -- tests/ui/test_categories.py
```

The domain tests cover casing, stable spelling, duplicate claims, ordering,
empty indexes, unknown lookups, and incremental updates. The UI tests cover Page
Information chips, the preview footer, the browser and its empty state, standard
page navigation, edits, the search filter, and that browsing creates no files.
