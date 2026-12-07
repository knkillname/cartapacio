# Design

## Context

See `proposal.md`. The UI lives mostly in `window.py`, with editor and preview
views in their own modules. Adwaita supplies typography and icon themes.

## Decisions

### 1. Automated source audit

`tests/unit/test_strings.py` parses `window.py` with `ast`, skips docstrings, and
checks user-facing literals for the forbidden terms "vault" and "slug". It walks
`Gio.Menu.append_item` labels and requires ellipses on every action that opens a
dialog.

### 2. Symbolic icon names

Every `icon_name=` and `Gtk.Image.new_from_icon_name(...)` argument must end in
`-symbolic`. This keeps icons recolourable and theme-aware.

### 3. Typography comes from Adwaita

The audit rejects `font-family` and `font-size` in GTK source. Custom CSS classes
are limited to standard Adwaita names (`navigation-sidebar`, `boxed-list`,
`dim-label`, `caption`, `error`, `suggested-action`).

### 4. Results

The audit found no violations in production code: menus already use ellipses
(`New Page…`, `Rename…`, `Move…`, `Delete…`, `Add Attachment…`), all icons are
symbolic, and no widget sets a font. The test locks those properties in.

## Risks / Trade-offs

- **String extraction is heuristic** → Only `window.py` literals are audited; new
  modules should be added to `GTK_SOURCES` when they gain UI strings.
- **Machine-readable tokens are skipped** → Lowercase hyphenated enum values such
  as `invalid-slug` are not user-facing and are excluded.
