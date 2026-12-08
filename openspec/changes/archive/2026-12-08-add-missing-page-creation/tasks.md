# Tasks

## 1. Shared missing-target creation

- [x] 1.1 Add the window path that maps a resolved link or wanted target to a slug: strip `.md`, reject trailing-directory targets, non-Markdown extensions, escaped paths, and invalid page-name segments; verify with unit or UI tests for each rejection.
- [x] 1.2 Reuse `CreatePage` for the accepted target, show the specific collision, missing-parent, and write errors as toasts, and leave the vault unchanged on failure; verify the failure tests.
- [x] 1.3 On success, rescan the vault, open the new page in Edit, and show “Page Created”; verify the created file contains the contract header and `# <leaf>`.
- [x] 1.4 Document the immediate-creation behavior and its refusals in `docs/user/usage.md`; verify the documented path matches the behavior.

## 2. Create from preview links

- [x] 2.1 Route a missing `.md` or extensionless preview page target through the shared creation path instead of the “Page not found” toast; verify a click creates and opens the page.
- [x] 2.2 Keep attachments, non-page paths, and missing directories on the existing toast path; verify each case in the preview UI tests.
- [x] 2.3 Document what happens when a reader clicks a missing page link in `docs/user/usage.md`; verify the docs build includes it.

## 3. Create from Wanted pages

- [x] 3.1 Add an `on_wanted(path)` callback to `SpecialPagesDialog`, make Wanted rows activatable, and expose an accessible activation label; verify the dialog test activates a row.
- [x] 3.2 Wire the window callback to the shared creation path, close the Special pages surface as the new page opens, and rebuild the list when reopened; verify the created path disappears from the rebuilt list.
- [x] 3.3 Document creating from Wanted pages in `docs/user/special-pages.md`; verify the docs build includes it.

## 4. Discard the current edit session

- [x] 4.1 Add a **Discard** header button visible only in Edit mode with a tooltip and accessible label; verify the button is hidden in preview and shown in edit.
- [x] 4.2 Capture the baseline document when an edit session begins, and remember the created slug and origin key when a missing page is created; verify entering and leaving Edit resets the session state.
- [x] 4.3 Implement Discard for an existing page: cancel pending autosave, refuse to overwrite a pending external conflict, write the baseline atomically, refresh the link graph, navigation, categories, and search, and return to preview; verify the revert and failure UI tests.
- [x] 4.4 Implement Discard for a page created in the session: cancel autosave, trash the page, rescan, return to the origin or nearest surviving parent, and show “Page Discarded”; verify the page file no longer exists and the origin page returns.
- [x] 4.5 Document Discard in `docs/user/usage.md` and the developer editor notes; verify the docs build and the editor tests describe the same behavior.

## 5. Integration verification

- [x] 5.1 Run `hatch check`, `hatch run oo`, `hatch test --cover`, `openspec validate --specs --strict`, and `hatch run docs`; verify all pass.
- [x] 5.2 Manually exercise a throwaway vault: create from a broken link, discard the new page, edit and discard an existing page, and create from a Wanted row; verify the tree, preview, and toasts stay coherent.

## Workflow follow-up

- Add the user-visible change to `CHANGELOG.md` under `Unreleased` during archive.
- Archive the change after review.
