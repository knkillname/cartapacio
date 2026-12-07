# Proposal

## Why

The HIG requires consistent language and visual conventions. User-facing strings
could drift toward technical terms, missing ellipses, inconsistent capitalization,
or non-symbolic icons without an automated check, and hard-coded typography can
silently break Adwaita scaling and accessibility.

## What Changes

- Audit menu labels and dialogs for header capitalization, ellipses on actions
  that require input, and familiar terms (no "vault" or "slug").
- Audit GTK icon names for the `-symbolic` convention.
- Audit GTK widgets and CSS for hard-coded fonts and non-standard CSS classes.
- Add `tests/unit/test_strings.py` to enforce these conventions.
- Fix any violations found by the audit.

## Capabilities

### New Capabilities

- `writing-conventions`: user-facing string, icon, and typography conventions.

### Modified Capabilities

None.

## Impact

- New `tests/unit/test_strings.py`.
- Only production strings and styles that violate the conventions would change.
