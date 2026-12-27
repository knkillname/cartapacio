# Proposal

## Why

Pages own resource bundles whose assets must be discoverable and manageable without treating unmanaged files as resources. Users need a temporary Resources mode with grid/list views, collision-safe Add, validated Rename with link rewriting, Delete with trash-backed Undo, system-handler opening, and safe fallbacks.

## What Changes

- Implement pure core resource ownership/listing (bundle walk excluding subpage content/bundles, hidden/symlink/ignored entries), collision-safe Add, pending page materialization, validated rename/no-overwrite, exact snapshot/remove, and image kind classification.
- Extend persistent trash store with resource entries, host resource operations with link rewriting/suppression/refresh, service restore of resource trash entries with collision rejection, and validated resources IPC handlers plus Electron multi-file chooser.
- Add Resources Pinia store and ResourcesView/RenameResourceDialog UI with header Resources toggle, grid/list presentations, thumbnails/fallback icons, empty/loading placeholders, accessible actions, delete Undo via trash restore, and spec header visibility policy for global/page/view/mode controls; add POTFILES entries and tests.

No spec-level behavior changes (implements page-resources and notebook-trash resource requirements).
