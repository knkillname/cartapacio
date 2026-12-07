# Tasks

## 1. Domain value objects

- [x] 1.1 Create `src/cartapacio/domain/__init__.py` and `src/cartapacio/domain/slug.py` with immutable `PageName` validation for non-empty NFC text, Unicode letters/digits/underscore, leading digits, and Python keywords; document that non-NFC input is rejected; verify with `tests/domain/test_slug.py` cases for `Roadmap`, `2026_notes`, `diseño`, `a_b`, `class`, `My Page`, `my-page`, `my.page`, empty, `..`, `a/b`, and NFD input.
- [x] 1.2 Add `Slug` parsing and relationships in `slug.py`: reject empty segments, `.`, `..`, leading/trailing slashes, and `.md`; expose leaf, display name, parent, child, `from_page_path`, and a case-folded collision key; verify with `tests/domain/test_slug.py` cases for `Projects/Design/Notes`, parent/child behavior, and case collisions.
- [x] 1.3 Add `VaultPath` in `slug.py` as a pure relative POSIX path with a representable root, rejection of absolute paths, empty input, and `..` escapes, plus parent, child, `from_slug`, and a case-folded collision key; verify with `tests/domain/test_slug.py` cases for root, `w/diagram.png`, `/etc/passwd`, `../outside`, and relative parent/child behavior.

## 2. Domain boundary

- [x] 2.1 Add `tests/domain/test_import_boundary.py` that inspects the domain package source and asserts it does not import `gi`, `Gtk`, `Adw`, or other GTK modules; verify `hatch test tests/domain -q` passes.

## 3. Integration verification

- [x] 3.1 Run `hatch check` and verify Ruff and Pyrefly pass.
- [x] 3.2 Run `hatch test --cover` and verify the suite passes and the 90% coverage gate is met.
- [x] 3.3 Run `openspec validate add-slug-and-path-value-objects --strict` and verify the change is valid.

## Workflow follow-up

- Review the value-object API and edge cases with the user.
- Archive the change after review and verification are accepted.
