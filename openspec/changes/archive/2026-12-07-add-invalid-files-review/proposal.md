# Proposal

## Why

Files that cannot become pages currently disappear from the reader silently. The
scanner already records why each file was ignored, but only Preferences exposes a
count. Readers need a visible count, a reason list, and a refresh when a file is
repaired.

## What Changes

- Show a persistent banner such as "3 Files Are Not Valid Pages" with Review.
- List every invalid path and reason in a dialog.
- Offer a Copy Paths action.
- Never rename or edit invalid files.
- Refresh the invalid report on watcher events, so a repaired file becomes a page.
- Add integration and UI tests.

## Capabilities

### New Capabilities

- `invalid-files-review`: invalid-file counts, reason reporting, copyable paths,
  and external-repair refresh.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` tracks invalid entries and owns the banner/review dialog.
- Watcher handling refreshes when an invalid file changes.
- Preferences counts reuse the same invalid-entry data.
