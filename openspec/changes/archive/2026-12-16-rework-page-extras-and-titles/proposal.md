# Proposal

## Why

Read view currently leaks bookkeeping chrome into the Markdown document: Page Information appears as a collapsible panel below the rendered body instead of living with the page's metadata in the Properties dialog, the Table of Contents is rendered outside the Markdown surface as a page extra, and a separate static title heading duplicates the page identity above the Markdown while newly created pages start with an empty body. This makes the reading surface feel unlike a self-contained Markdown document and splits page metadata across two unrelated places.

## What Changes

- Keep the `Properties` menu item in the page menu and sidebar context menu, but move all Page Information sections (`What Links Here`, `See Also`, `Related Pages`, and `Page Facts`) into the Properties dialog alongside the existing editable `Tags` field and read-only `Created` and `Updated` rows. Remove the Page Information panel and the Read-view page-extra boxes entirely.
- Keep the `page-information` capability enabled by default and toggleable in Preferences: when enabled, the Properties dialog computes and shows the Page Information sections; when disabled, the dialog keeps only the base page properties. Activating a page entry closes the dialog and opens the target through normal navigation. Derived information remains in memory with no note modifications.
- Render the Table of Contents as a collapsible Contents side panel on the right side of the Read view, controlled by a header toggle, only when the `toc` capability is enabled and the document contains headings with extractable text. The panel overlays the content at compact widths and is hidden in Edit view, with no TOC widget embedded in the Markdown body or page extra above or below it. Entries keep document order, heading-level indentation, duplicate-heading distinctions, heading navigation, keyboard access, and refresh behavior.
- Remove the static title heading shown above the Markdown body in Read view. The visible page title in Read view comes from the Markdown content itself; sidebar and window-title labels keep using the resolved display title, and Edit view keeps the inline title field.
- **BREAKING**: Newly created pages write a leading Markdown H1 into the body using the page's visible title/ID: a titled page gets `# <Title>`, and a new untitled page gets `# Unnamed Page N` while still omitting the YAML `title`. Renaming a page updates its filename and YAML `title` but does not rewrite an existing body H1. Existing notes and plain Markdown files are not modified.
- Update capability contribution declarations so capabilities can contribute structured side-panel content and structured page-detail sections rendered by the Properties dialog, without Read-view page extras.
- Update `README.md` and the affected OpenSpec capability specifications.

### Design overview

```mermaid
flowchart TD
    subgraph Core["UI-independent core"]
        Cap["Capability registry"]
        PageInfo["PageInformationCapability"]
        Toc["TocCapability"]
        InfoData["compute_page_information"]
        Markdown["Markdown parser"]
        Preview["Preview renderer"]
        NoteCreate["New-page creation helper"]
    end
    subgraph Shell["GTK shell"]
        Props["Properties dialog"]
        Read["Read Markdown view"]
        TocPanel["Right Contents side panel"]
        Edit["Edit view"]
        Sidebar["Sidebar / window title"]
        Nav["Normal page navigation"]
    end
    PageInfo --> InfoData
    PageInfo --> Props
    Props --> Nav
    Toc --> TocPanel
    TocPanel --> Read
    Preview --> Read
    Markdown --> Preview
    NoteCreate --> Edit
    Read --> Sidebar
```

```mermaid
classDiagram
    direction LR
    class Capability {
        <<interface>>
        +descriptor()
        +parserOptions()
        +sidePanel(context)
        +pageDetails(context)
    }
    class PageInformationCapability {
        +pageDetails(context)
    }
    class TocCapability {
        +sidePanel(context)
    }
    class PropertiesDialog {
        +renderBaseProperties()
        +renderPageDetails()
        +refreshDetails()
    }
    class ContentsSidePanel {
        +renderEntries()
        +toggleVisibility()
    }
    class PageCreator {
        +createTitledPage()
        +createUntitledPage()
        +leadingTitleHeading()
    }
    Capability <|.. PageInformationCapability
    Capability <|.. TocCapability
    PropertiesDialog --> PageInformationCapability : consumes declared sections
    ContentsSidePanel --> TocCapability : consumes side-panel contribution
    PageCreator --> NoteFile : writes body H1 on creation
```

The change keeps page-information computation and TOC derivation in UI-independent capability modules (single responsibility), reuses the existing Markdown renderer, page navigation, properties target loading, and note codec instead of creating parallel paths (DRY), and removes the Read-view page-extra surface by moving information to its natural Properties home and the TOC into a dedicated right-hand side panel (KISS/SOLID).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `page-information`: Page Information sections move from a Read-view panel into the Properties dialog and are absent from the Markdown view; entries navigate from the dialog and the capability toggle controls section visibility.
- `page-toc`: The table of contents becomes a collapsible right-hand side panel beside the Read view instead of a page extra above the body.
- `page-metadata`: The `Properties` dialog gains capability-gated Page Information sections while keeping tag editing, timestamps, targeting, and keyboard behavior.
- `note-editor`: Read view no longer shows a separate static title heading above the Markdown body; the body renders as the self-contained document while sidebar/window title and Edit title field keep display-title behavior.
- `note-management`: Newly created pages include a leading body H1 matching the page's visible title/ID, including untitled placeholders; renames do not modify the body H1.
- `markdown-notes`: Newly created note files start their Markdown body with a title H1 derived from the page's visible title/ID; existing notes remain untouched.
- `markdown-capabilities`: Capability contributions support structured side-panel content and structured page-detail sections for the Properties dialog; Read-view page-extra boxes are removed.

## Impact

- Affects `src/capabilities/mod.rs`, `src/capabilities/page_information.rs`, `src/capabilities/toc.rs`, `src/preview.rs`, `src/app/preview_view.rs`, `src/app/properties.rs`, `src/app/extras.rs`, `src/app/pages.rs`, `src/app/widgets.rs`, `src/app.rs`, `src/notebook/manage.rs`, `src/note.rs`, and related unit tests.
- Removes the `page_extras_before` and `page_extras_after` Read-view containers and the static `read_title_label`.
- Adds no third-party dependencies, no on-disk metadata, and no notebook migration. Existing notes remain byte-for-byte unchanged until edited; only newly created pages receive the initial body H1.
- Updates `README.md` and the modified capability specifications.
