# Design

## Context

See `proposal.md`. `VaultTree.ignored` carries `IgnoredFile(path, problem)` and
`VaultTree.collisions` carries case-insensitive slug groups. The scanner already
separates pages from invalid files.

## Decisions

### 1. One invalid-entry list

`set_vault` converts ignored files and collisions into `(path, reason)` entries.
Ignored reasons use the scanner enums (`invalid-slug`, `missing-header`,
`malformed-header`, and so on) mapped to readable text. Collisions become one
entry per group.

### 2. Persistent banner

A dedicated `Adw.Banner` sits above the external-change banner. Its title is
`1 File Is Not a Valid Page` or `N Files Are Not Valid Pages`, and Review opens
the dialog. The banner hides when the list is empty.

### 3. Review dialog

`review_invalid_files` lists up to 50 path/reason pairs in an
`Adw.AlertDialog`. Close is the default; Copy Paths writes the paths to the
clipboard as `text/plain` and shows a toast.

### 4. Refresh on repair

Watcher batches already trigger a rescan for structural changes. They now also
refresh when an event path is in the current invalid list, so modifying an
invalid file is noticed. A repaired file enters the tree and leaves the banner.

### 5. No automatic changes

The application only reads invalid files. It never renames, rewrites, or deletes
them.

## Risks / Trade-offs

- **Readable reasons are a mapping** → Unknown enum values fall back to the raw
  value.
- **Dialog truncates at 50 entries** → Keeps the dialog usable; the count stays
  accurate.
- **Clipboard provider** → Uses a `text/plain` byte provider, which works in
  GTK 4 without a text widget.
