# Design

## Context

Core note codec already exposes `getTags`/`setTags`, Markdown parser extracts links/headings, and link classification resolves internal targets. OS-32 computes page information purely in memory over the scanned page tree and exposes tag/metadata editing through a host operation and Vue modal.

## Decisions

- Core `computePageInformation` loads valid marker notes from `scanNotebook` page paths, classifies Markdown `link` destinations through existing link rules, counts only `open-page`/`open-pending-page` targets whose page base exists in the page tree, excludes images/external/broken/escaping/self, sorts backlinks by lower-case title then path, preserves first-appearance order for See Also, orders Related Pages by shared distinct tag count then title, ignores invalid tag shapes/malformed/unreadable notes, and produces structured facts (words = body whitespace tokens like the reference implementation; headings via core parser). Pending/folder targets compute backlinks and empty optional facts without writing.
- Core `updatePageTags` normalizes trimmed unique tags, reads/parses existing notes, refuses non-list tag metadata before touching bytes, updates tags + `updated` via atomic baseline write preserving body/unknown metadata/created, and materializes a missing content file only when tags are added (managed note with title/body unchanged/mime marker). Service operations call core, suppress watcher echoes, refresh workspace, return updated properties + snapshot; blocked errors map to structured `not-a-note`.
- `usePropertiesStore` flushes pending edits before loading properties, fetches `pages:properties`, keeps dialog/error/saving state, saves tags via `pages:save-tags`, applies snapshot updates, refreshes active page when its base matches, and closes before opening activated Page Information links through normal `openContentPath` navigation. `PropertiesDialog` focuses the tags entry, supports Enter/comma commit and chip remove buttons with `Remove tag %1$s` accessible labels, shows immutable notice/disabled input for non-list tags, inline save errors, timestamps, and a capability-gated collapsible `Page Information` group with link sections and facts; Esc/Close dismiss without applying uncommitted text.

## Diagram

```mermaid
classDiagram
    class PageInfoCore {
      +computePageInformation()
      +updatePageTags()
    }
    class PropertiesOperation {
      +getPropertiesOperation()
      +savePageTagsOperation()
    }
    class PropertiesStore {
      +openProperties()
      +addTags()
      +removeTag()
      +activateLink()
    }
    class PropertiesDialog
    PropertiesOperation --> PageInfoCore
    PropertiesStore --> PropertiesOperation : pages:properties/save-tags
    PropertiesDialog --> PropertiesStore
    App --> PropertiesDialog
```

Derivation stays pure and in-memory; host owns persistence/snapshots; renderer store owns dialog lifecycle and normal navigation (SRP/DRY/KISS).

## Risks

- Malformed/non-list tag shapes must remain byte-identical: core checks `getTags` before writing and UI disables editing when `tagsEditable` is false; tests assert file unchanged.
- Dialog load happens asynchronously before opening so the tags input exists for initial focus; failing loads toast without opening. Uncommitted text is cleared on open/close.
