# Design

## Context

See `proposal.md` for motivation and `specs/` for the required behavior. The current architecture has three relevant seams:

- `FeatureSet` resolves active capabilities from `RequestedPreferences`; capabilities may contribute parser options, preview inline/block elements, and `PageExtra` values. The GTK shell renders `page_extras` from `src/app/extras.rs` into `page_extras_before` and `page_extras_after` boxes around the Read `GtkTextView`.
- `TocCapability::page_extras` builds a collapsible Contents `PageExtra`, while `PageInformationCapability::page_extras` builds link/fact sections from `compute_page_information`. `src/app/properties.rs` currently opens an `AdwDialog` containing only the tags editor and read-only `Created` / `Updated` rows.
- Read view is a read-only `GtkTextView` populated by `parse_markdown_with` → `render_document_with_context` → `apply_preview`. SVG elements are attached to text child anchors. The shell also shows a static `read_title_label` above the Read body. New pages are written by `notebook::create_note_at_path` / `create_untitled_note` / `create_note` through `Note::new(title, "", now)`.

The core capability modules are GTK-free and unit tested; the repository enforces a 1000-line limit per Rust source file.

## Goals / Non-Goals

**Goals:**

- Move Page Information into the existing `Properties` dialog using a generic, UI-independent page-detail contribution, and remove the Read-view page-extra surface and containers.
- Show the Table of Contents in a collapsible right-hand side panel beside the Read view, rendered from a generic side-panel contribution with heading navigation and a header toggle.
- Remove the static Read title heading while preserving sidebar/window display-title rules and the Edit title field.
- Give newly created pages a leading Markdown H1 matching their visible title/ID, without rewriting existing notes or rename behavior.
- Keep capability computation, preview modeling, and page creation UI-independent and unit tested.

**Non-Goals:**

- No Markdown parser changes for strict CommonMark rules, no new Markdown syntax marker such as `[TOC]`, and no note-format migration.
- No automatic H1 insertion when an existing implicit directory draft is materialized or when an existing note is edited/saved.
- No synchronization of a body H1 when a page is renamed or its title is cleared.
- No live filesystem watcher, persistent index, network access, or new third-party dependencies.
- No redesign of LaTeX math, Mermaid diagrams, sidebar, tasks, or note management dialogs beyond the changes above.

## Decisions

### 1. Replace Read-view page extras with focused declarative capability contributions

`Capability` exposes focused contribution hooks instead of the generic Read-view `page_extras` placement:

- `side_panel(&self, context: &PageContext<'_>) -> Option<SidePanel>` for structured side-panel content rendered beside the Read view.
- `page_details(&self, context: &PageContext<'_>) -> Vec<PageDetail>` for structured sections rendered generically in the Properties dialog.

`PageExtra` / `PageExtraPlacement` / `PageExtraSection` / `PageExtraEntry` become `PageDetail` / `PageDetailSection` / `PageDetailEntry` without before/after placement, and `PageDetailAction` keeps `OpenPage` and `None`. `FeatureSet` gains `side_panel` and `page_details`; `src/app/extras.rs` is removed and generic detail rendering lives with the Properties dialog.

`SidePanel` carries a stable `id`, panel `title`, and ordered `SidePanelEntry` values with `label`, `level`, and `SidePanelAction` (`HeadingAnchor { ordinal }` or `None`). `FeatureSet::side_panel` resolves the first active capability contribution in registry order, leaving capability modules GTK-free and the shell free of capability-specific logic.

Alternative considered: keep `page_extras` and render it inside the Properties dialog. Rejected because placement types would remain misleading, and Read-view rendering would still carry an unused extra-box path (KISS/DRY).

### 2. Page Information inside the Properties dialog

`PropertiesTarget` will carry the target page's notebook-relative base path in addition to its content path, note, draft state, and open state. For an open or sidebar target, the dialog builds a `PageContext` from the target note, a parsed document of its body, the target relative path, the notebook root, and the current notebook snapshot, then asks the active feature set for `page_details`. `compute_page_information` remains the single source for backlinks, outgoing links, related pages, and facts; malformed or unreadable other notes are still skipped.

The dialog layout keeps the existing header bar, `Tags` token editor, read-only `Created` and `Updated` rows, focus on the tags entry, error label, and Close/Esc behavior. It adds a scrolled content area and a details container below the base rows that renders each active `PageDetail` as a collapsible `AdwExpanderRow` inside boxed lists. When `page-information` is disabled, `page_details` yields no entries and only the base properties remain. When enabled, the details show `What Links Here`, `See Also`, `Related Pages`, and `Page Facts`.

After a successful tag save inside the dialog, the dialog recomputes and re-renders the details container from the saved note and updated notebook snapshot without rebuilding the tags row or losing focus. Page entry activation must not cause the dialog's normal close-focus restoration to fight navigation: the dialog records a pending page target, closes, then opens that page through `request_open_note`; `focus_after_properties` is skipped when a navigation target was requested. Existing flush-before-open and context-menu targeting rules stay unchanged.

Alternative considered: add Page Information to a separate dialog or sidebar panel. Rejected because the user explicitly chose to keep the `Properties` menu label and extend that dialog, and keeping one dialog reuses the existing target loading, tag persistence, and keyboard flow.

### 3. Table of Contents as a right-hand side panel

`TocCapability::side_panel` derives a `SidePanel` titled `Contents` from `collect_headings(context.document)`, skipping empty-text headings and returning `None` when no entries remain. Each `SidePanelEntry` carries the heading text, level, and `SidePanelAction::HeadingAnchor { ordinal }`. The TOC remains a capability: disabled state yields no side panel, and no note bytes change.

In the GTK layer, the main content page is wrapped in an `AdwOverlaySplitView` with `sidebar-position` set to end, `pin-sidebar` enabled, and bounded side-panel widths. The sidebar contains `TocPanel`: a scrollable right-hand surface with a `Contents` heading and a boxed list of flat entry buttons indented by heading level. A header toggle button labeled `Table of Contents` is shown only for Read pages that have side-panel entries and toggles the split view's `show-sidebar` state; the panel and toggle are hidden in Edit view, in tasks view, for pages without headings, and when the capability is disabled. At compact widths a breakpoint collapses the split view so the panel overlays the content.

Entry activation invokes the existing `scroll_to_heading(ordinal)` using the adjusted `preview_headings`; no second heading index is introduced. The side panel scrolls independently, keeps entries in logical focus order, exposes accessible names containing heading text and level, and leaves the Markdown buffer untouched. A leading H1 in the body is an ordinary document heading and is included in the entries. The old `TocCapability::page_extras` path, `page_extras_before` / `page_extras_after` containers, and embedded document-start preview element are removed.

Alternative considered: anchor a TOC widget at the start of the `GtkTextView` document flow. Rejected after visual testing because child-anchored widgets are constrained by the text flow and rendered too narrow to read comfortably; a native right-hand `AdwOverlaySplitView` side panel gives the contents a stable width, independent scrolling, and responsive overlay behavior.

### 4. Remove the static Read title heading and add creation-time body H1

The `read_title_label` widget and its update/clear/visibility code are removed from `ShellUi`, `ContentWidgets`, `widgets.rs`, and `pages.rs`. Read view contains only the rendered Markdown body; sidebar labels and window subtitle still use `page_display_title`. Edit view keeps `note_title_entry` and its inline rename behavior. No metadata display is removed from the sidebar or Edit title field.

New-page body creation is centralized in the library creation path. `create_note_at_path` computes the visible display title from the supplied title and relative content base using `page_display_title`, normalizes line breaks so a title remains a single ATX heading, and writes `# <display title>\n` as the initial body via `Note::new`. This covers `create_note`, `create_untitled_note` (`# Unnamed Page 1` with omitted YAML `title`), and journal note creation (`# 2026-12-14`). `Note::save_new_note` remains a format-neutral codec save, so implicit directory drafts and existing notes are not retrofitted with headings. `rename_page` already preserves the body while updating path and YAML `title`, so H1 synchronization is intentionally not added.

Alternative considered: derive the H1 during rendering from metadata instead of writing it into new files. Rejected because the user asked for the H1 to be added when creating a page and for the page ID/metadata heading to be invisible; writing it once into new Markdown keeps the visible title in the file and leaves existing notes untouched.

### SOLID, DRY, and KISS architecture diagrams

```mermaid
classDiagram
    direction LR
    class Capability {
        <<interface>>
        +descriptor() CapabilityDescriptor
        +parserOptions() Options
        +previewBlock(block, context) Option~PreviewElement~
        +sidePanel(context) Option~SidePanel~
        +pageDetails(context) Vec~PageDetail~
    }
    class PageInformationCapability {
        +pageDetails(context) Vec~PageDetail~
    }
    class TocCapability {
        +sidePanel(context) Option~SidePanel~
    }
    class FeatureSet {
        +sidePanel(context)
        +pageDetails(context)
    }
    class PropertiesDialog {
        +renderBaseRows()
        +renderDetails(details)
        +refreshDetailsAfterTagSave()
    }
    class ContentsSidePanel {
        +render(panel)
        +toggleVisibility()
    }
    class PageCreator {
        +writeNewNote(target, title, relativePath)
    }
    Capability <|.. PageInformationCapability
    Capability <|.. TocCapability
    FeatureSet --> Capability : resolves active hooks
    PropertiesDialog --> FeatureSet : page details
    ContentsSidePanel --> FeatureSet : side panel
    PageCreator --> Note : writes initial H1 body
```

Single responsibility separates capability computation (`PageInformationCapability`, `TocCapability`), declaration resolution (`FeatureSet`), rendering (`ContentsSidePanel`, `PropertiesDialog`), and file creation (`PageCreator`).

```mermaid
flowchart LR
    Existing["Existing rules"] --> Info["compute_page_information"]
    Existing --> Link["resolve_link"]
    Existing --> Title["page_display_title"]
    Existing --> Display["page_display_title / slugify_title"]
    Existing --> Headings["collect_headings"]
    Info --> Props["PropertiesDialog details"]
    Headings --> Side["Contents side panel"]
    Display --> Creator["create_note_at_path"]
    Creator --> Codec["Note codec / atomic write"]
    Title --> Sidebar["Sidebar + window title"]
```

Existing link resolution, note loading, tag parsing, title fallback, heading collection, heading offset adjustment, navigation, and properties target/save paths are reused rather than duplicated.

```mermaid
sequenceDiagram
    actor User
    participant Props as Properties dialog
    participant Caps as FeatureSet
    participant Core as PageInformation
    participant Nav as Page navigation
    User->>Props: Open Properties
    Props->>Caps: page_details(page context)
    Caps->>Core: compute from notebook snapshot
    Core-->>Props: sections and entries
    User->>Props: Activate page entry
    Props->>Props: close with pending target
    Props->>Nav: request_open_note(target)
    Nav-->>User: target page opens in Read view
```

The simplest end-to-end flow keeps one modal Properties dialog and one existing navigation path, with no persistent index, watcher, or parallel renderer.

## Risks / Trade-offs

- [Right-hand TOC side panel competes with the Markdown content for width] → Use bounded `AdwOverlaySplitView` sidebar widths, keep the main content clamped, and collapse the split view at compact widths so the panel overlays content; verify long headings, duplicate entries, independent scrolling, collapse/expand, and high-contrast/large-text readability manually.
- [Header TOC toggle could fall out of sync with Read/Edit/tasks state or capability changes] → Track TOC availability and user open state in `ShellState`, update visibility and pressed state in `sync_controls`, and guard programmatic toggle updates with a transient flag; cover the visibility rules with helper tests.
- [Properties dialog may become tall with many sections/entries] → Put dialog content in a scrolled area while keeping Tags and timestamps first and initial focus on the tags entry; keep collapsible sections to control length.
- [Sidebar context-menu properties target is not the open page] → Build the PageContext from the target's own note/relative path and current notebook snapshot, never from the open editor state, and keep existing tests for open editor/selection/history preservation.
- [Activating a page entry could restore focus to the old page after closing] → Mark a pending navigation target before closing and skip normal close-focus restoration when that target is set.
- [Tag edits should refresh derived sections without losing dialog focus] → Recompute only the details container after a successful save and keep the tags row/entry alive.
- [New H1 behavior could surprise existing tests or users expecting empty new bodies] → Scope it strictly to page/journal creation paths, update unit tests and README, preserve existing notes and implicit draft materialization behavior, and document that rename does not rewrite the body H1.
- [Removing `PageExtra` APIs touches multiple modules and specs] → Update capability docs and tests together, remove the unused Read-view extras module/containers, and keep modules below the 1000-line source limit by extracting dialog detail rendering if needed.

## Migration Plan

No on-disk migration or notebook conversion is required. Existing notes keep their exact bytes; only notes created after this change start with the title H1. Existing `preferences.conf` stays valid because capability identifiers and defaults are unchanged. Rolling back reverts the UI and capability code; notes created with a leading H1 remain ordinary Markdown files and still open in earlier versions, and any derived TOC/Page Information remains in memory only.

## Open Questions

None.
