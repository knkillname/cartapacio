# Design

## Context

See `proposal.md` for motivation and `specs/` for behavioral requirements. The current codebase already stores a page `X` as `X.md` plus an optional same-named folder `X/` for subpages, and `scan_directory` in `src/notebook/mod.rs` merges them. It accepts plain `.md` files and directories as pages, ignores all other files, debounces autosave in the GTK shell, renders `Inline::Image` as link-styled alt text, and resolves only relative `.md` links through `src/notebook/links/mod.rs`.

The new design keeps the folder-note layout but makes note identity explicit and gives every page folder a recursive bundle meaning: `X/` holds both subpages and assets, with valid marker-valid `.md` files defining pages. Core library modules must stay GTK-free and source files must stay under 1000 lines.

## Goals / Non-Goals

**Goals:**

- One marker-based page identity shared by scanning, links, templates, initial pages, and Page Information.
- Recursive page bundles with deterministic asset ownership and transparent asset folders.
- Pending pages and missing-link drafts that never write files until explicitly saved after modification.
- Explicit save semantics: modified pages write on Done, `Ctrl+S`, or leaving (equivalent to Done), with no debounce autosave.
- A HIG-compliant temporary Resources mode with grid/list presentation, supported image thumbnails, Add…, rename, delete-with-undo, and system-handler activation.
- Native inline rendering of supported images in Read view and accessible broken-link states.
- Shared link classification and rewrite machinery used by rendering, activation, Page Information, and page/asset moves.

**Non-Goals:**

- Registering a desktop MIME type or file-manager association.
- Backward compatibility or migration for pre-1.0 notes without the marker.
- Rendering raw HTML, video, audio, PDF, or Office files inside the app.
- Fetching remote images or any network access in Read view.
- Animated GIF playback beyond what the platform texture loader provides.
- Editing non-image assets inside the app; the OS default handler owns them.

## Architecture

```mermaid
classDiagram
    class NoteHeader {
        +parse_front_matter()
        +has_cartapacio_marker()
    }
    class NotebookScanner {
        +scan(root, ignored) Notebook
        +classify_directory() PageState
    }
    class Page {
        +base_path
        +has_content_file
        +pending
        +bundle_relative_paths()
    }
    class ResourceStore {
        +assets(page) ResourceEntry[]
        +add(page, source_files)
        +rename(page, old, new)
        +delete(page, path) DeletedAsset
        +restore(snapshot)
    }
    class LinkResolver {
        +classify(root, note_rel, destination) LinkResolution
    }
    class LinkRewriter {
        +rewrite_page_move(root, old_base, new_base)
        +rewrite_asset_rename(root, old_asset, new_asset)
    }
    class PreviewRenderer {
        +render(document, features, context, link_states)
    }
    class ResourceExplorer {
        +grid_or_list()
        +open_with_system()
        +undo_toast()
    }
    NoteHeader --> NotebookScanner : validates pages
    NotebookScanner --> Page : discovers
    ResourceStore --> Page : owns assets
    LinkResolver --> Page : resolves targets
    LinkResolver --> PreviewRenderer : provides link state
    LinkRewriter --> ResourceStore : keeps references valid
    ResourceExplorer --> ResourceStore : manages assets
    ResourceExplorer --> LinkResolver : opens assets with OS
```

The diagram applies SOLID and DRY by keeping one note-marker parser, one link classifier, one link-rewrite engine, and one resource store as independently testable UI-independent responsibilities; KISS by storing everything in plain files with no manifest, database, or new persistence format.

### Page discovery and ownership

`document/note.rs` owns front-matter parsing and exports a header-only inspection API returning a note header or a non-note classification. The marker is `mime: application/x-cartapacio-note`; managed fields remain validated as before, and a `.md` without a valid marker is never a page. Reading only the front matter avoids loading large bodies while scanning.

`notebook/mod.rs` uses header inspection to classify every non-hidden `.md` file and directory. A marker-valid `X.md` creates page `X` and claims sibling `X/` as its bundle. A directory containing at least one descendant marker-valid page is a pending page and owns its directory as its bundle; a directory with no descendant pages is a transparent asset folder when it is inside a page bundle (so assets remain owned by the nearest owning page) and unmanaged at notebook root. Assets are any non-page files under a page bundle excluding subpage content files and subpage bundles. Hidden entries and symlinks are never followed, and `ignored_folders` exclude page and asset discovery for their subtree.

### Link classification and rendering

`notebook/links` gains a single classifier that returns both the target action and presentation state:

```mermaid
sequenceDiagram
    participant User
    participant ReadView as Read view
    participant Resolver as LinkResolver
    participant Preview as PreviewRenderer
    participant OS as System handler
    participant Editor as Edit draft

    User->>ReadView: activate link
    ReadView->>Resolver: classify destination
    Resolver-->>ReadView: Available page / Pending / Broken / Asset / External
    alt existing page
        ReadView->>Editor: open page in Read view
    else missing or pending page
        ReadView->>Editor: open in-memory Edit draft
    else asset or external
        ReadView->>OS: launch default handler
    else broken
        ReadView->>ReadView: show toast error
    end
```

Preview rendering receives the resolved state through a UI-independent classifier abstraction, avoiding a dependency from `document/` to `notebook/`. `PreviewTag::Link` carries the presentation state so `read_view` applies the broken-link color and non-color underline cue; click handling uses the same classification to open pages, open drafts, launch assets, or show errors. Page Information reuses the same resolver so backlink detection follows page/asset distinctions consistently.

### Explicit saving and pending drafts

`ShellState` drops the debounce autosave timer and `AUTOSAVE_DELAY`; `flush_pending_changes` remains only as an explicit save path used by Done, `Ctrl+S`, navigation, window close, and quit. A page is written only when its title or body differs from the saved baseline. Done saves and switches to Read view; `Ctrl+S` saves and stays in Edit; leaving the page or window behaves like Done. Failures keep the draft and banner. The existing content-based modified check guarantees reverting edits writes nothing.

Pending pages and missing-link drafts live in memory as `Note::draft` state. The missing-link path is validated with the existing path helpers and ignored-folder checks; on explicit save the application creates missing safe parent directories, writes the marker-valid note atomically, reloads the notebook, and selects the new page. Missing-link draft titles use plain-text link label or destination stem; pending pages use the directory name. No heading is injected on draft materialization.

### Resource Explorer

The main content stack gains a temporary `Resources` child backed by `src/app/resources/` (split into small files if needed to stay under the line limit). `ViewMode` (or a page-view state alongside `ViewMode`) adds `Resources`; the header view group exposes a pressed-state toggle, hidden in Edit/Tasks, while Edit remains reachable; navigation resets to Read; Contents is hidden transitively exactly like Edit without changing `toc_open`.

The explorer defaults to a grid of thumbnails/icon tiles with a list presentation for metadata. Supported images (PNG, JPEG, GIF, SVG, WebP when available) show thumbnails loaded through GDK loaders or existing `document/svg` rasterization; other assets show symbolic icons. Add… uses `FileDialog` with multiple selection, copies files into the page bundle root, creates the bundle lazily, and suffixes colliding names before the extension. Rename rejects hidden/escaping/colliding names and rewrites relative references through the shared asset-link rewriter. Delete snapshots exact bytes and shows `Resource deleted` with Undo; conflicts never overwrite. Any asset mutation on a pending page materializes its marker note file with its pending title before or atomically with the operation.

Resource Explorer activation delegates to `GtkFileLauncher`/system handler. HIG accessibility follows list/grid view guidance: accessible names, keyboard activation and context menus (`Menu`/`Shift+F10`), focus order, empty-state `AdwStatusPage`, and large-text/high-contrast support.

### Inline image assets and broken links

`document/preview` gains a declarative image-asset element referencing a notebook-relative path with alt/title and fallback text. The app validates containment and symlinks, resolves the path relative to the current note, loads supported raster images through GDK or SVG through existing `resvg` rasterization, and inserts a `GtkPicture`-based child anchor into the Read text view with an accessible `Img` role/label/description. Images fit the reading measure with sane pixel limits and caches; missing, unsupported, escaping, symlinked, failed, or remote images show fallback without breaking offsets. No network requests occur.

Themes gain a contrast-checked broken-link color token (`Palette` plus Automatic derivation). High contrast flattens color while keeping the error/wavy underline cue. Broken links remain text tags with destination metadata so keyboard activation, tooltips, and toasts behave consistently.

## Decisions

- **Marker in YAML rather than MIME sniffing/glob registration**: avoids shared-mime-info limitations and desktop integration; one predicate drives every feature. Alternative: `X_assets_` sibling folders or MIME registration were rejected as more conventions/complexity.
- **Recursive bundle with transparent asset folders**: reuses existing page folder and move/delete machinery; no reserved suffix. Alternative: dedicated resource subfolder added nesting and collision handling; asset-only page folders were rejected.
- **Pending pages only for intermediate directories containing pages**: preserves navigation for Journal/year/month and nested page paths without turning asset folders into phantom pages; opening/links never write until modified and saved.
- **Explicit save via Done/Ctrl+S/leaving**: matches user intent for manual commits; removes timing races from autosave while keeping loss protection through save-like leaving and Retry banners.
- **Single link resolver and rewrite engine**: DRY for preview, clicks, Page Information, and asset/page renames; keeps behavior consistent and testable headlessly.
- **Resource Explorer as third temporary content mode**: gives full space to grid/list per HIG grid-view guidance instead of squeezing assets into the existing Contents pane; Contents behavior remains untouched in Read.
- **Native image scope limited to CommonMark images**: reuses GDK/resvg with no new runtime library dependency; OS handles all other assets and all activations.
- **Resource rename rewrites Markdown references**: keeps assets discoverable and links valid; deletion uses undo instead of confirmation dialogs per HIG.

## Risks / Trade-offs

- [Scanning reads every `.md` header] -> extract only front matter up to the closing delimiter and read bounded prefixes; document performance tests with plain non-note files.
- [Pending pages and assets ownership on materialization] -> pending page owns its directory immediately; creating `X.md` never moves or drops assets and tests cover the transition.
- [Missing-link draft save needs parent directories] -> reuse validated path checks and cleanup failed created directories; never overwrite a concurrently created file.
- [Large images can block UI or consume memory] -> async texture loading, size/pixel limits, bounded cache, fallback on failure; SVG uses existing raster limits.
- [Broken link color may be the only cue in high contrast] -> always pair with error/wavy underline and tooltip/accessible description; contrast tests in all themes.
- [Asset rename can break links] -> resolve and rewrite all relative references through the shared destination rewrite engine, collecting errors like page rename.
- [Removing autosave changes user workflow] -> every exit path saves modified pages like Done, failures keep editor open with Retry, and docs/manual UI verification cover the new behavior.
- [Existing notes lack the marker] -> accepted pre-1.0 breaking change; docs and tests are updated in this change, and no migration UI is added.

## Migration Plan

No file-format migration is required or provided before 1.0: existing `.md` files without `mime: application/x-cartapacio-note` become assets inside bundles or ignored outside them. Implementation updates repository docs pages to carry the marker and refreshes the documentation notebook. Rollback is a code revert; no external state format is added, and Resources mode is not persisted in `state.conf`.
