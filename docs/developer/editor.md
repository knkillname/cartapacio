# ✏️ Editor internals

:::{admonition} ⚡ TL;DR
`EditorView` is a `GtkSourceView` wrapper. `Autosave` owns the debounced atomic
write. `CartapacioWindow` owns the edit-session baseline and the Discard
behavior.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `EditorView` | Markdown source view, front-matter highlighting, formatting shortcuts |
| `Autosave` | Debounced document writes, flush, cancel, and failure callbacks |
| `CartapacioWindow` | Preview/Edit switching, baseline capture, Discard, conflicts |

`Autosave` does not import GTK and is exercised without a graphical environment.

## 🔁 Edit-session lifecycle

Entering Edit mode records the current editor text as the session baseline.
Leaving Edit mode flushes the pending document and clears the baseline and the
creation markers.

While editing, changes schedule an autosave. The saved file and the editor
buffer may therefore differ from the baseline even before the reader asks to
discard.

## ↩️ Discard

The **Discard** header button is visible only in Edit mode. It performs one of
two actions:

- **Existing page**: cancel the pending autosave, write the baseline document
  back through `FileSystemPageRepository`, refresh the link graph, navigation,
  categories, and search, reset the editor text, and return to preview.
- **Page created in this session**: cancel the pending autosave, delete the page
  file, rescan the vault, and return to the page that was open before creation
  or to the nearest surviving parent.

A brand-new page is deleted directly rather than trashed: it has no history
worth keeping, and the direct delete works in temporary and restricted
environments.

If a baseline write fails, the editor stays open and the existing save-failure
banner explains the problem. If the file changed on disk while editing,
`_conflict_path` is set; Discard reveals the conflict review instead of
overwriting the external version.

## 🧪 Tests

```console
hatch test -- tests/ui/test_editor.py tests/ui/test_preview.py
```

The editor tests cover discard visibility, restoring an existing document,
dropping a pending autosave, write failure, and external conflicts. The preview
tests cover creating a page from a missing link and discarding that page.
