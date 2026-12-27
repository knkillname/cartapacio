# Proposal

## Why

Notebook discovery, slug-based page creation, rename/move/delete/restore, journal paths/calendar, and initial-page/namesake resolution are the core of Cartapacio's page model. These pure operations must work through the StorageAdapter port so Electron, tests, and future adapters share identical behavior.

## What Changes

- Implement slugifying, name segment splitting, unnamed-page allocation, display titles, and deterministic page ordering.
- Implement cancellable notebook scanning through StorageAdapter with marker-valid pages, bundles, pending ancestors, ignored folders, hidden/symlink exclusion, and deterministic sorting.
- Implement page/folder creation plans/operations with headings/templates, rename/move/delete snapshot/restore, descendant remapping, journal paths/open-or-create, Monday-start month calendar/entry marks, and initial namesake page resolution.
- Add unit tests using the in-memory storage adapter.

No spec-level behavior changes.
