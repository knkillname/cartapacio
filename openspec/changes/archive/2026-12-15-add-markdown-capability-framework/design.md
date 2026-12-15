# Design

## Context

See `proposal.md` for motivation and the delta specs under `specs/` for observable behavior. Today `src/markdown.rs` exposes `markdown_options()` returning only `Options::ENABLE_TASKLISTS` and `parse_markdown()` builds a `Document` of blocks and inline spans; `src/preview.rs` flattens that document into `PreviewDocument { runs: Vec<PreviewRun> }` with semantic `PreviewTag`s; `src/app.rs` calls `parse_markdown` and `render_document` when entering Read view, and `src/app/preview_view.rs` inserts text runs into a `GtkTextBuffer` in a `GtkTextView`. Links and tasks reuse `parse_markdown`, so they must keep the strict baseline. App state persists only last notebook and window geometry in `src/state.rs` under `$XDG_STATE_HOME`; there is no preferences file or capability toggle. The repository forbids unsafe code, denies all/pedantic/nursery Clippy lints, requires rustdoc documentation, and provides no plugin loader or UI preference surface.

## Goals / Non-Goals

**Goals:**

- Provide a static declarative capability registry that is the single source of truth for identifiers, UI metadata, defaults, availability, and contributions.
- Persist enabled states outside notebooks and generate the Preferences dialog automatically from descriptors.
- Keep existing strict parsing/rendering APIs stable for links, tasks, and default behavior.
- Define declarative, UI-independent contribution types for parser/model additions, embedded preview elements, and page-extra sections, with a generic GTK rendering path.
- Implement heading anchors plus the `toc` capability as a complete vertical slice through registry, preferences, Read view, and accessibility.

**Non-Goals:**

- Runtime plugin discovery, dynamic libraries, scripting, or third-party distributed extensions.
- Per-notebook or per-page capability overrides in this change.
- Implementing LaTeX, Mermaid, or Wikipedia-style page extras; later changes consume the contract established here.
- Adding capability-specific preferences beyond enable/disable or changing Markdown files/front matter.
- Designing editor toolbars, commands, or sidebar extension hooks.

## Decisions

### Compile-time registry and feature resolution

Represent each capability as a static value carrying a `CapabilityDescriptor` (stable ID, label, description, default enabled, availability) plus optional declarative contributions. `src/capabilities/mod.rs` owns the ordered `CAPABILITIES` list, registry validation helpers, and `FeatureSet` resolution from requested preferences and availability. A small `Capability` trait or equivalent descriptor-plus-contribution struct is used; contributions have no-op defaults so most capabilities only declare metadata and one hook. Core modules never receive GTK types.

`FeatureSet` exposes query helpers by stable ID and supplies enabled capability hooks to parser, preview, and page-extra generation. Resolution applies defaults for missing values, ignores unknown IDs, and separates a capability's persisted requested state from whether it is active (`requested && available`). Registry validation rejects duplicate IDs, non-kebab-case IDs, empty labels/descriptions, and invalid descriptors in unit tests.

Alternative considered: an enum of capabilities enumerated throughout the UI. It is type-safe but spreads knowledge of every capability across parser, preferences, and rendering code and makes adding one require edits in several unrelated matches. A static descriptor list with declarative results localizes additions to one module and one entry.

Alternative considered: runtime loading of shared libraries or scripts. Rejected because Rust has no stable ABI, the crate forbids unsafe code, and sandbox/versioning concerns outweigh the need; in-repository contributors rebuild the app anyway.

### Parser and preview extension pipeline

Keep `markdown_options()` and `parse_markdown()` as strict-baseline helpers so links, tasks, and existing tests retain CommonMark plus task-list behavior. Add feature-aware entry points such as `markdown_options_with(&FeatureSet)` and `parse_markdown_with(body, &FeatureSet)` that combine the strict baseline with contributions from enabled capabilities. Capabilities that add parsing declare parser options and document/model additions; they do not mutate note bytes.

Extend the preview model from a flat list of text runs into an ordered sequence of content items (text runs plus declarative extension items) or an equivalent structure that preserves text-run behavior and carries extension elements with fallback text. `render_document` remains the baseline entry point; a feature-aware renderer accepts the enabled capability contributions. The GTK layer renders standard extension item kinds generically and uses `GtkTextChildAnchor` or an equivalent inline/block child widget mechanism for embedded elements. When a requested extension cannot be rendered, its declared fallback text is shown in place.

Page extras are structured data (`id`, title, placement before or after body, collapsible state or section list, entries with label/action). The GTK layer renders a standard collapsible panel and entries; actions distinguish heading anchors from notebook page navigation. The core library computes extras from UI-independent page context (document headings, notebook snapshot) and never creates GTK widgets.

Alternative considered: letting capabilities return GTK widgets directly. This would violate the core/UI separation convention and make capability logic untestable without a display; declarative result types keep core tests headless and let the GTK layer centralize accessibility and theming.

### Heading anchors for navigation extras

While rendering a document for Read view, collect heading metadata (ordinal index, level, plain-text label, and character offset in the rendered text buffer) alongside the preview content. Character offsets are used because GTK buffer offsets count Unicode scalar values, matching the existing `apply_preview` offset accounting. Page-extra target actions reference heading ordinals, and the app maps the ordinal to the current rendered offset before scrolling and focusing the Read view. Duplicate headings therefore remain distinct without slug collisions.

The TOC capability derives entries by walking parsed blocks in document order, skipping headings without extractable plain text and excluding the static page title. Entries use heading level indentation and target actions by heading ordinal. The Contents section uses a collapsible header button and a list of flat activatable controls placed above the page body inside the readable-width clamp. Activating an entry scrolls the buffer to the heading offset, places the cursor there, and focuses the Read view so keyboard reading continues. The section is hidden in Edit view or when there are no headings; toggling re-renders Read view. Collapsed/expanded state is per rendered page and not persisted.

### Preferences persistence and dialog

Add `src/preferences.rs` with an app-wide `CapabilityPreferences` store. Path resolution mirrors `src/state.rs`: `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, otherwise `$HOME/.config/cartapacio/preferences.conf`. The versioned `key=value` format uses `version=1` and `<capability-id>=true|false` lines, percent-free slug keys, UTF-8 text, and an atomic temporary-file-plus-rename save. Missing, unreadable, malformed, or unsupported-version files resolve to descriptor defaults; unknown IDs are ignored. If no config base directory is available, preferences remain in memory for the session without failing startup. Writes occur on toggle changes only and never touch notebook paths.

Use a separate config file rather than extending `state.conf` because window/session state and user preferences have different lifecycles and XDG directories; `state.conf` lives under state and may be regenerated or removed without losing user choices. GSettings was rejected because it requires installed schema resources and desktop integration not present in the current single-binary project; a small key/value file matches existing patterns and remains testable in the container.

The Main Menu gains `Preferences` before `About Cartapacio` (with a separator). It opens a modal `AdwPreferencesDialog` containing an `AdwPreferencesPage` and generated `AdwSwitchRow`s in registry order: title from label, subtitle from description or availability reason, switch bound to requested state, row insensitive when unavailable. Toggling updates the in-memory store, persists atomically, and if a page is visible in Read view re-renders it with the resolved `FeatureSet`; in Edit view the new setting applies when returning to Read. Focus enters the dialog on open and Esc closes it.

Alternative considered: per-notebook preferences stored in the notebook folder. Rejected to keep folders portable and free of app manifests; a later change can add app-config keyed per-notebook overrides if needed.

### SOLID/DRY/KISS architecture diagrams

#### SOLID: capability owns behavior, app owns generic rendering

```mermaid
classDiagram
    class Capability {
        <<interface>>
        +descriptor() CapabilityDescriptor
        +parserOptions() Options
        +previewElements(document) PreviewElement
        +pageExtras(context) PageExtra
    }

    class CapabilityDescriptor {
        +id: String
        +label: String
        +description: String
        +defaultEnabled: bool
        +availability: Availability
    }

    class CapabilityRegistry {
        +descriptors() CapabilityDescriptor
        +resolve(preferences, availability) FeatureSet
    }

    class TocCapability {
        +descriptor() CapabilityDescriptor
        +pageExtras(context) PageExtra
    }

    class PageExtra {
        +id: String
        +title: String
        +placement: Placement
        +entries: PageExtraEntry
    }

    class PreviewElement {
        +accessibleSource: String
        +fallbackText: String
    }

    class GenericPageExtraPanel
    class GenericEmbeddedPreviewRenderer
    class ReadView

    CapabilityRegistry o-- CapabilityDescriptor
    CapabilityRegistry o-- Capability
    Capability <|.. TocCapability
    CapabilityDescriptor --> Capability
    TocCapability ..> PageExtra : produces
    Capability ..> PreviewElement : produces
    GenericPageExtraPanel ..> PageExtra : renders
    GenericEmbeddedPreviewRenderer ..> PreviewElement : renders
    ReadView --> GenericPageExtraPanel
    ReadView --> GenericEmbeddedPreviewRenderer
```

Each capability implements one contract and owns its metadata and declarative results. Parser, preview model, and GTK renderers depend on shared contracts rather than specific capability modules.

#### DRY: one descriptor feeds preferences, persistence, and rendering

```mermaid
classDiagram
    class Capability {
        +descriptor() CapabilityDescriptor
    }

    class CapabilityDescriptor

    class CapabilityRegistry {
        +descriptors() CapabilityDescriptor
        +validate() Result
    }

    class PreferenceRow {
        +label: String
        +description: String
        +active: bool
        +sensitive: bool
    }

    class RequestedPreferences {
        +isRequested(id) bool
        +setRequested(id, enabled)
    }

    class PreferencesStore {
        +load(path) RequestedPreferences
        +save(path, preferences) Result
    }

    class FeatureSet {
        +isActive(id) bool
        +options() Options
    }

    Capability --> CapabilityDescriptor
    CapabilityDescriptor --> CapabilityRegistry
    CapabilityRegistry ..> PreferenceRow : generates
    CapabilityRegistry ..> FeatureSet : resolves
    PreferenceRow --> RequestedPreferences
    RequestedPreferences --> PreferencesStore
    RequestedPreferences --> FeatureSet
```

Capability metadata is written once in the module descriptor and reused for UI labels, accessibility text, default resolution, availability display, persistence validation, and tests.

#### KISS: compile-time list and plain key/value file

```mermaid
sequenceDiagram
    actor Developer
    actor User
    participant Module as Capability Module
    participant Registry as Static Registry
    participant Build as Cargo Build
    participant Dialog as Preferences Dialog
    participant Store as preferences.conf
    participant Read as Read View

    Developer->>Module: Add descriptor and contribution
    Developer->>Registry: Add one static entry
    Build->>Registry: Compile static list
    Build->>Dialog: Generate switch rows
    User->>Dialog: Toggle capability
    Dialog->>Store: Atomic write
    Store-->>Dialog: Persisted state
    Dialog->>Read: Re-render with FeatureSet
```

There is no loader, manifest, plugin ABI, or dependency injection container. Adding the TOC capability means adding its module and one registry entry, while preferences and rendering plumbing are shared.

## Risks / Trade-offs

- [Existing strict parser/preview APIs are relied on by links, tasks, and tests] → Keep existing entry points as strict-baseline wrappers, add feature-aware variants, and keep tests covering disabled capabilities as strict CommonMark.
- [Stale heading anchor offsets after re-render or buffer replacement] → Recompute heading offsets with every Read view render and resolve TOC actions against the latest rendered metadata; clear old child widgets when replacing buffer contents.
- [A capability registered without tests or with duplicate IDs breaks generated preferences] → Validate descriptors in unit tests and test resolution with unknown IDs and unavailable capabilities.
- [Toggling preferences while in Edit view or with unsaved changes causes confusing renders] → Persist and update `FeatureSet` immediately, re-render only when Read view is active, and let the next Read render pick up changes after the normal flush path.
- [Preferences file path unavailable or corrupt] → Fall back to defaults and in-memory session state without failing startup or writing inside notebooks.
- [TOC pushes content or becomes noisy on pages with many headings] → Make the section collapsible, omit it when there are no headings or the capability is disabled, and keep entries compact with readable indentation.
- [Heading navigation in `GtkTextView` can steal focus or fail with duplicate headings] → Use heading ordinals with rendered character offsets, focus the Read view after scrolling, and cover duplicate headings in unit/UI checks.
- [Generated preferences list grows long as capabilities are added] → Use a preferences page with native scrolling and descriptor order; add groups later only if needed.

## Migration Plan

No data or note migration. Existing installations keep default disabled capability states and behave like strict CommonMark plus task lists. `preferences.conf` is created outside notebooks on the first toggle and unknown entries are ignored. Rollback removes the capability modules, preferences UI, and Read view extras; notes remain unchanged and old preference files are simply ignored by earlier versions.

## Open Questions

None blocking. Exact grouping of future preferences rows and additional capability contribution hooks can be adjusted when LaTeX, Mermaid, and page-info capabilities are implemented without changing this registry contract.
