# Tasks

## 1. Sidebar model and rows

- [x] 1.1 Add `SidebarNode` and build a tree model from the scanned vault; verify the fixture exposes sections and pages in order.
- [x] 1.2 Add the list factory with expander, icon, label, and navigation-sidebar styling; verify rows render for sections and pages.
- [x] 1.3 Add selection handling for sections and pages; verify the content placeholder and title change.

## 2. Empty state and expansion

- [x] 2.1 Add the sidebar empty/list stack and empty-vault status page; verify both no-vault and empty-vault messages.
- [x] 2.2 Add `expanded-sections` settings and restore/save expansion; verify expansion survives a relaunch.
- [x] 2.3 Bind F9 to the sidebar toggle; verify the accelerator is registered.

## 3. Verification

- [x] 3.1 Add sidebar UI tests; verify tree contents, selection, empty state, expansion, and F9.
- [x] 3.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 3.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
