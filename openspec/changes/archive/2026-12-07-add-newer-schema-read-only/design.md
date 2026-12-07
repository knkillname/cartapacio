# Design

## Context

See `proposal.md`. `PageHeader.is_supported` already compares the parsed schema
version with `SUPPORTED_SCHEMA_VERSION`, and `Page.is_supported` forwards it.
The scanner includes newer pages because their header is structurally valid.

## Decisions

### 1. Read-only is a page state

`_update_read_only_state` checks `node.page.is_supported` first. Unsupported
pages reveal the newer-schema banner, hide the permission read-only banner,
deactivate the editor, disable the edit toggle and page menu, and leave the
preview available.

### 2. Details dialog

The banner's Details action presents an `Adw.AlertDialog` naming the page's
schema version and the supported version, and states that the page is read-only.

### 3. Guard every mutation path

Save, keep-mine, rename, move, delete, new-child-page, and add-attachment all
return early for an unsupported page. The page menu is also insensitive. The
watcher and search still read the file normally.

### 4. No writes at all

Opening the page only reads it. The editor is not populated with a writable
state and no operation is offered, so the header and body stay byte-for-byte
unchanged.

## Risks / Trade-offs

- **Page menu disabled entirely** → Simpler than selectively disabling actions;
  Copy Link is also unavailable for newer pages.
- **Search still indexes body** → Read-only pages remain discoverable.
- **Supported pages restore controls** → Navigating to an older page re-enables
  the edit toggle and menu.
