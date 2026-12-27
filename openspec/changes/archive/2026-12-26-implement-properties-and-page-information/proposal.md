# Proposal

## Why

Users need a modal Properties dialog for any page (header page menu or sidebar context menu) to edit string tags as tokens, inspect read-only managed timestamps, and—when the `page-information` capability is enabled—view in-memory backlinks, outgoing links, tag-related pages, and page facts without modifying notes during derivation.

## What Changes

- Add pure core page-information computation (distinct sorted backlinks including implicit pending directory links, first-appearance outgoing internal links, shared-tag related pages ordered by shared count/title, page facts title/path/tags/timestamps/headings/words, malformed note tolerance) and tag persistence preserving body/unknown metadata/created, rejecting non-list tag shapes, and materializing pending pages on first tag add with managed front matter.
- Add host `pages:properties` and `pages:save-tags` service operations/handlers with memory-only computation, watcher suppression, snapshot refresh, and structured error mapping; add `PagePropertiesDto`/`PageInformationDto` models and IPC channels.
- Add Properties Pinia store and PropertiesDialog with focused tag input, token chips with accessible remove labels, Enter/comma commit, read-only Created/Updated rows, inline errors, capability-gated collapsible Page Information group/subsections/facts, keyboard navigation, and normal-navigation activation of entries; wire Page Menu and sidebar context Properties; add POTFILES entries and core/service/component tests.

No spec-level behavior changes (implements page-metadata and page-information requirements).
