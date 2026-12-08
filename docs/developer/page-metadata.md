# 🗂️ Page metadata internals

:::{admonition} ⚡ TL;DR
`cartapacio.domain.pages.metadata` validates the optional front-matter fields and
returns non-fatal diagnostics. `PageHeader` attaches the result without changing
the raw header. Search indexes the metadata text, and `PageInfoDialog` renders a
read-only summary built from `PageOutline`, the file timestamp, and `LinkGraph`
counts.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `MetadataField`, `MetadataKind`, `FIELDS` | Declarative registry of optional keys |
| `MetadataParser` | Validate a YAML mapping and collect diagnostics |
| `PageMetadata` | Typed values plus `search_text` |
| `MetadataDiagnostic` | Field name and readable message |
| `PageOutline` | Title, headings, and word count from the body |
| `PageInfoDialog` | Read-only GTK surface |
| `LinkGraph.inbound_count` / `outbound_count` | Link counts for the dialog |

The metadata parser and the outline are GTK-free.

## ✅ Validation rules

`MetadataParser.parse` never raises for optional fields:

- A string field returns a stripped non-empty string, otherwise a diagnostic.
- A boolean field returns `True` or `False`, otherwise a diagnostic.
- A list field accepts one string or a list, drops non-string and empty entries,
  and deduplicates case-insensitively while keeping the first spelling.
- Unknown keys are ignored silently.

`PageHeader.parse` keeps the required-field rules unchanged, stores the parsed
values on `header.metadata`, and repeats the diagnostics on
`header.metadata_diagnostics`.

## 🧾 Source preservation

The parser only reads the mapping produced from the first front-matter block.
`PageHeader.raw` is still the exact original block, so `Page.to_document()`
round-trips a page with unknown keys byte for byte.

## 🔎 Search integration

`SqliteSearchIndex` appends `PageMetadata.search_text` to the body when it builds
the FTS document. The table shape does not change, so existing indexes keep
working; rebuilding picks up new metadata.

## 📄 Page Information

`PageInfoDialog` receives:

- the `Page`,
- a `PageOutline` computed from `page.body`,
- the optional modified time,
- inbound and outbound link counts.

It builds `Adw.ActionRow` values grouped under **Page** and **Metadata**, plus a
**Metadata Warnings** group when diagnostics exist. It contains no entry widgets.
The window action is `win.page-info`; the modified time comes from the page file's
`st_mtime`, and the counts come from the window's `LinkGraph`.

## 🧪 Tests

```console
hatch test -- tests/domain/test_page_metadata.py tests/domain/test_page_outline.py
hatch test -- tests/ui/test_page_info.py tests/integration/test_search_index.py
```

`tests/integration/test_search_index.py` covers a metadata-only match, and the
UI tests assert that opening the dialog leaves the page bytes unchanged.
