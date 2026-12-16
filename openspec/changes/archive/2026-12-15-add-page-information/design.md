# Design

## Context

See `proposal.md` for motivation and `specs/page-information/spec.md` for requirements. This change builds on `add-markdown-capability-framework`: capabilities contribute declarative page-extra sections rendered by a generic GTK panel in Read view, with entries carrying anchor or page-navigation actions. Existing core modules already provide the needed rules: `notebook::scan_notebook` discovers pages, `note::load_note` parses front matter and exposes `Note::tags()` while distinguishing malformed YAML and unexpected tag shapes, `page_display_title` resolves fallback titles, `markdown::parse_markdown` yields block/inline structures including `Inline::Link`, and `links::resolve_link` classifies external, unsupported, missing, escaping, existing-note, and implicit-directory targets. The app currently opens pages through a central navigation flow that updates selection and history; Read view re-renders on page changes and capability toggles.

## Goals / Non-Goals

**Goals:**

- Compute deterministic, UI-independent page-information sections from the current notebook snapshot: `What Links Here`, `See Also`, `Related Pages`, and `Page Facts`.
- Reuse existing note loading, Markdown parsing, link resolution, title fallback, tag parsing, and timestamp behavior without duplicating rules.
- Render a collapsible, accessible panel below the Read body through the framework's generic page-extra rendering and open pages through the existing navigation flow.
- Skip malformed/unreadable notes safely and keep all derived information in memory with no on-disk metadata or persistent index.

**Non-Goals:**

- Adding new front matter fields, custom `[[links]]`, automatic semantic embeddings, tags editing, or changes to note links/tasks.
- Persistent backlink indexes, file watchers, background database, or network search.
- Showing the panel in Edit view, on the Tasks view, or in the sidebar.
- Modifying note files or rewriting links when displaying or activating entries.
- Ranking related pages by content similarity beyond shared string tags.

## Decisions

### UI-independent section computation

Add a core `page-information` computation module (for example `src/capabilities/page_information.rs`) that receives a read-only page context: notebook root and current page relative content path, current note data, and notebook page inventory. It returns structured `PageExtra` data compatible with the framework contract, containing sections with entries and actions (`OpenPage { relative_path }` or similar) plus read-only fact rows.

The computation scans the current notebook snapshot on demand when Read view renders with the capability enabled. It uses `scan_notebook`/`load_note` to load pages, skips pages whose `load_note` returns an error (malformed YAML, non-UTF-8, unreadable), and parses each readable body with the strict baseline parser. Existing `resolve_link(root, source_relative, destination)` is called for every inline Markdown link destination with the source page's relative path; `Inline::Image` destinations are not counted as page links, and links inside code blocks are naturally absent because the parser represents code blocks as code. External, unsupported, missing, escaping, or non-`.md` destinations are ignored. Implicit-directory page identity compares the resolved internal relative content path with the open page's relative content path.

The current page's own outgoing links use the same link extraction; resolved internal target paths are deduplicated preserving first appearance for `See Also`. Backlinks iterate other pages, deduplicate source pages, and sort by case-insensitive display title with relative path as a deterministic tie-breaker. Related Pages use `Note::tags()`; pages returning `None` for unexpected `tags` shapes are skipped, shared distinct string tags determine count, and results sort by shared count descending then display title/path. Page Facts derive display title with existing fallback rules, relative path, tags or empty indication, created/updated timestamps when available, heading count via recursive block traversal, and body word count as whitespace-separated tokens of the body after front matter. For implicit directory targets without a `.md` file, display titles fall back to the directory base using `page_display_title` without creating files.

Alternative considered: maintaining a persistent backlink/semantic index on disk or in memory. Rejected for this capability because notebooks are modest local folders, correctness after external edits and rename/move operations is simpler on demand, and the project intentionally avoids manifest/index files. An in-memory cache invalidated on notebook mutation can be added later without changing observable behavior.

### Panel content and placement

The capability contributes one collapsible page extra placed after the Read page body inside the readable-width `AdwClamp`. Sections render in a fixed order: `What Links Here`, `See Also`, `Related Pages`, and `Page Facts`. Empty link/related sections display concise accessible empty messages (for example `No pages link here yet`); page facts are always present for a readable page. Entries are rendered as flat activatable controls that expose descriptive accessible names (including their section and destination title) and activate with pointer click, Return, or Space. Page entry actions call the app's existing page-opening flow so sidebar selection, history, unsaved-change flushing if needed, and Read/Edit mode behavior stay consistent. No entry action modifies files.

The panel uses the framework's generic collapsible page-extra section control (disclosure button with expanded-state accessible property, revealer/list content) rather than a custom one-off widget, and therefore appears/hides on capability toggle and is hidden in Edit view. Collapsed/expanded state is rendered per Read view and not persisted.

### Refresh and resilience

Read view construction/re-render calls the capability with the current notebook snapshot, so opening a page or returning to Read after edits/rename/move/delete/undo/toggle recomputes sections. No file watcher is introduced; external filesystem edits are picked up on the next Read view render or notebook reload, matching existing app behavior. If the notebook scan fails as a whole, the panel degrades to page facts for the open page if available or an empty state, while existing app-level notebook error feedback remains unchanged. Malformed individual notes are skipped.

### SOLID/DRY/KISS architecture diagrams

#### SOLID: computation separated from panel rendering and navigation

```mermaid
classDiagram
    class Capability {
        <<interface>>
        +descriptor() CapabilityDescriptor
        +pageExtras(context) PageExtra
    }

    class PageInformationCapability {
        +descriptor() CapabilityDescriptor
        +pageExtras(context) PageExtra
    }

    class PageInformationProvider {
        +backlinks(context) BacklinkEntry
        +seeAlso(context) PageEntry
        +relatedPages(context) RelatedPageEntry
        +pageFacts(context) FactRow
    }

    class PageExtra {
        +id: String
        +title: String
        +placement: Placement
        +sections: PageExtraSection
    }

    class PageExtraEntry {
        +label: String
        +action: PageExtraAction
    }

    class GenericPageExtraPanel {
        +render(extra) Widget
    }

    class PageNavigator {
        +openPage(relativePath)
    }

    Capability <|.. PageInformationCapability
    PageInformationCapability --> PageInformationProvider
    PageInformationCapability ..> PageExtra : contributes
    PageExtra --> PageExtraEntry
    GenericPageExtraPanel ..> PageExtra : renders
    GenericPageExtraPanel --> PageNavigator : activates entries
```

The capability computes structured, testable sections without GTK dependencies. The generic panel renders entries and delegates activation to the app's existing navigation flow.

#### DRY: reuse existing notebook, link, and metadata rules

```mermaid
classDiagram
    class PageInformationCapability
    class NoteLoader {
        +loadNote(path) Note
    }
    class NotebookScanner {
        +scanNotebook(root) Notebook
    }
    class MarkdownParser {
        +parseMarkdown(body) Document
    }
    class LinkResolver {
        +resolveLink(root, source, destination) LinkTarget
    }
    class PageTitleResolver {
        +pageDisplayTitle(title, basePath) String
    }
    class TagReader {
        +tags(note) Option
    }

    PageInformationCapability --> NotebookScanner
    PageInformationCapability --> NoteLoader
    PageInformationCapability --> MarkdownParser
    PageInformationCapability --> LinkResolver
    PageInformationCapability --> PageTitleResolver
    PageInformationCapability --> TagReader
    NoteLoader ..> TagReader : provides Note metadata
    MarkdownParser ..> LinkResolver : yields link destinations
```

Existing core rules remain the single implementation of link resolution, path containment, implicit-directory handling, title fallback, tag shape safety, and timestamps.

#### KISS: compute from the current snapshot with no persistent index

```mermaid
sequenceDiagram
    actor User
    participant Read as Read View
    participant PageInfo as PageInformationCapability
    participant Snapshot as Notebook Snapshot
    participant Panel as PageExtraPanel
    participant Nav as Page Navigator

    User->>Read: Open page with capability enabled
    Read->>PageInfo: pageExtras(pageContext)
    PageInfo->>Snapshot: scanNotebook and load readable notes
    Snapshot-->>PageInfo: notes and per-note load results
    PageInfo->>PageInfo: compute sections and skip malformed notes
    PageInfo-->>Read: PageExtra sections
    Read->>Panel: Render collapsible panel below body
    User->>Panel: Activate page entry
    Panel->>Nav: Open page through normal flow
    Nav->>Read: Render selected page
```

No manifest, database, watcher, or background service exists; the panel is a deterministic function of the current notebook files and open page.

## Risks / Trade-offs

- [Scanning and parsing every note on each Read render can be slow in very large notebooks] → Compute only when the capability is enabled, keep implementation linear and allocation-light, and allow an in-memory snapshot cache invalidated on notebook mutations later without changing the contract.
- [Link resolution must handle implicit directory pages and rename/move paths exactly like navigation] → Always call `resolve_link` with the source note's relative path and compare notebook-relative content paths; cover implicit directories and renamed paths in unit tests.
- [A malformed or unreadable note could break panel computation] → Skip individual `load_note` errors and continue; degrade panel gracefully if the notebook snapshot itself cannot be scanned.
- [Derived related pages could surprise users or expose metadata] → Keep scope strictly local in-memory shared tags and label the section clearly; no network or on-disk side effects.
- [Refreshing after mutations may be missed if only certain app paths re-render] → Recompute during every Read view render and ensure surface-changing app flows call the existing Read re-render path; test edit, rename/move, delete/undo, and toggle flows manually.
- [Panel length can crowd long pages] → Keep it collapsible below the body and use concise entries with accessible empty states.

## Migration Plan

No note or data migration. Capability is disabled by default, so existing Read views are unchanged until the user enables `Page Information`. Rollback removes the capability module and panel rendering; notes and notebooks contain no derived data to migrate.

## Open Questions

None blocking. Additional semantic sections or persistent caches can be added later as separate capabilities or performance changes without modifying the note format.
