# Tasks

## 1. Section overview

- [x] 1.1 Replace the section placeholder with a section stack and list; verify children render in order with icons.
- [x] 1.2 Add child row activation; verify pages open the page placeholder and sections open their overview.
- [x] 1.3 Add the Empty Section status page; verify a section without children shows it.
- [x] 1.4 Add the title and breadcrumb; verify a nested section shows `Projects / Design`.
- [x] 1.5 Add the New Page button and action placeholder; verify it is visible only in a section overview.

## 2. Verification

- [x] 2.1 Add UI tests for overview rows, activation, empty state, breadcrumb, and New Page.
- [x] 2.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 2.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
