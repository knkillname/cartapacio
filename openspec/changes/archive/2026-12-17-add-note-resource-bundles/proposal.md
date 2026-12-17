# Proposal

## Why

Pages are currently defined by any non-hidden `.md` file or folder, plain Markdown without metadata is accepted, and non-Markdown files beside pages are invisible to the application. That leaves page identity ambiguous, ignores files users keep with their notes, and provides no way to browse or render page images and documents. A single page bundle convention with an explicit note marker makes pages, subpages, and assets unambiguous and gives resources a native GNOME home.

## What Changes

- **BREAKING** Require every Cartapacio note to carry `mime: application/x-cartapacio-note` in its YAML front matter as a managed field. Plain or malformed Markdown files are no longer pages: inside a page bundle they are assets; outside any bundle they are ignored and left untouched. No migration or compatibility layer is required before 1.0.
- Define page `X` as a bundle: sibling content file `X.md` plus optional folder `X/`. Everything inside `X/` belongs to `X` except valid Cartapacio `.md` subpages and their own bundles. Folders without pages are transparent asset folders of the owning page; folders never define pages by themselves.
- Show intermediate directories that contain pages (for example `Journal/2026/12/` or `Projects/diagrams/` with `Chart.md`) as pending pages. Opening a pending page or following a relative link to a missing `.md` page opens an in-memory Edit draft; no file is written until the user modifies it and then saves with Done or `Ctrl+S`, or leaves the page/window, which is equivalent to Done.
- Replace debounced autosave for all pages with explicit saving: a modified page is written only on Done, `Ctrl+S`, navigation, window close, or quit.
- Add a temporary third content mode, `Resources`, toggled from the header (`Read | Edit | Resources`). It replaces the main content area with a HIG resource explorer for the open page, while Contents is hidden.
- Render supported image assets inline in Read view (PNG, JPEG, GIF, SVG, and WebP when available) and show thumbnails for them in the resource explorer. All other assets, and every asset activation, are opened with the operating system default handler. CommonMark remains strict: no inline video, audio, PDF rendering, or HTML execution.
- Mark unresolved, escaping, ignored, and missing-asset links distinctly in Read view with a broken-link semantic color plus a non-color cue; links to missing `.md` pages remain activatable to open their drafts and become available once the page exists.
- Extend rename, move, delete, and undo to keep page bundles and assets together and to rewrite relative asset destinations when a page bundle moves.

```mermaid
classDiagram
    class Page {
        +base_path
        +content_file?
        +pending
    }
    class Bundle {
        +folder X/
        +assets
        +subpages
    }
    class ResourceExplorer {
        +list_or_grid()
        +add()
        +open_with_system()
    }
    class NoteHeader {
        +mime: application/x-cartapacio-note
        +managed_fields
    }
    Page "1" --> "0..1" Bundle : owns
    Page "1" --> "0..1" NoteHeader : marked by
    Bundle "1" --> "*" Page : subpages
    Page "1" --> "0..1" ResourceExplorer : displayed by
```

## Capabilities

### New Capabilities
- `page-resources`: Page resource bundle ownership and discovery, asset management, native supported image rendering, and the temporary Resource Explorer view.

### Modified Capabilities
- `notebook-workspace`: Pages require valid marker files; intermediate directories with pages become pending pages; bundle layout replaces implicit pages for asset folders.
- `markdown-notes`: Add the managed `mime` header marker; plain and malformed Markdown files are not notes.
- `markdown-links`: Open asset links with the system handler, open missing `.md` links as drafts, render broken link states accessibly, and rewrite asset paths inside moved bundles.
- `note-editor`: Open pending and missing-link drafts without writing, replace debounce autosave with explicit save on Done/Ctrl+S/leaving, and remove the malformed-note page path.
- `note-management`: Rename, move, delete, and undo handle pending pages and the complete asset bundle, including collision checks.
- `page-metadata`: Properties supports pending pages and materializes their note file when metadata edits count as a modification.
- `page-information`: Derived sections operate on marker-valid pages and pending pages, skip non-note files, and drop plain Markdown page facts.
- `notebook-interface`: Sidebar includes pending pages but not asset-only folders; the header exposes the Resources mode toggle.
- `reading-themes`: Add contrast-checked broken-link color roles and preserve non-color cues across themes and high contrast.
- `page-toc`: Contents panel and `F9` behavior are hidden or inert in Resources mode without overwriting stored visibility.
- `notebook-configuration`: Initial pages and templates require valid note markers, and ignored folders also exclude assets from managed resource surfaces.

## Impact

Affects the note codec and preview model (`src/document/`), notebook scanning, link resolution/rewriting, page management, initial-page and settings template flows (`src/notebook/`), page-information capability, Read-view theme tokens (`src/theme/`), and the GTK shell, sidebar, Read view, TOC panel, and new resource explorer UI (`src/app/`). No new system library dependency is required: image decoding uses existing GTK/GDK loaders and existing SVG rasterization; video/audio/PDF remain delegated to the operating system. Project documentation under `docs/` and workspace/filesystem behavior tests change substantially.
