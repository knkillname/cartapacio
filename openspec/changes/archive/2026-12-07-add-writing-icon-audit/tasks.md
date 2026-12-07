# Tasks

## 1. Audit

- [x] 1.1 Audit menu labels, buttons, banners, and dialogs for capitalization, ellipses, and familiar terms.
- [x] 1.2 Audit icon names for the symbolic convention.
- [x] 1.3 Audit GTK source and CSS for hard-coded fonts and non-standard classes.

## 2. Enforcement

- [x] 2.1 Add `tests/unit/test_strings.py` covering terms, ellipses, icons, fonts, and CSS classes.
- [x] 2.2 Fix any violations found by the audit (none were required).

## 3. Verification

- [x] 3.1 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 3.2 Run the audit and full suite (610 passed, 91% coverage).

## Workflow follow-up

- Archive the change after review.
