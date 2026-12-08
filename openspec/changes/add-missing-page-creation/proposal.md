# Proposal

## Why

A link to a page that does not exist yet currently ends in a “Page not found”
toast, even though the link already states where the page belongs. Readers must
leave the page, open the New Page dialog, and retype the path that the link
already contains. The Wanted pages list has the same problem: it shows the exact
missing paths but cannot act on them. Immediate creation removes that retyping,
and an in-editor Discard control makes the shortcut safe to try.

## What Changes

- Activating a broken internal page link in the preview creates the missing page
  at the link's resolved Wiki Folder path, using the standard page template, and
  opens it in Edit mode.
- Activating a Wanted pages row creates the missing page the same way.
- Creation is refused with a readable message when the target is not a valid
  page path, collides with existing content, has no existing parent location, or
  cannot be written. Non-page broken targets keep the current toast.
- Add a **Discard** button in the page header while editing. It restores the
  document as it was when the edit session began.
- Discarding a page created during the current edit session deletes that page
  and returns to the page from which creation was triggered.
- A Wanted pages activation closes the Special pages surface as the new page
  opens in Edit; reopening the surface rebuilds the list from the new vault
  state.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `page-creation`: Add creation from a missing target path without the New Page
  dialog, including validation, collision, parent, and write-failure behavior.
- `page-editor`: Add the Discard control, the edit-session baseline, and the
  difference between discarding an existing page and a page created in the
  session.
- `page-preview`: Broken internal page links create the missing page instead of
  only reporting a toast; non-page broken links keep the toast.
- `special-pages`: Wanted pages rows become activatable and create their missing
  page; the surface may modify the vault through that explicit action.

## Impact

- Preview link handling and page-creation entry points in `CartapacioWindow`.
- A reusable use case for creating a page at an exact target path.
- Editor session state and a new header control.
- `SpecialPagesDialog` callbacks and wanted-row activation.
- Unit, UI, and integration tests; user and developer documentation.
- No new runtime dependencies.
