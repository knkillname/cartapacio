# Design

## Context

See `proposal.md`. The scanner already detects collisions and directories,
`Page.create` builds the contract header and H1, and the window has edit mode
from Change 21.

## Goals / Non-Goals

- **Goals:** valid page creation, lazy namespaces, collision refusal, dialog
  validation, location selection, Ctrl+N, open-in-edit, toast.
- **Non-Goals:** templates, attachment creation, page deletion, and rename.

## Decisions

### 1. Repository creates parents lazily

`PageRepository.create_page` mirrors `write_page` but calls
`mkdir(parents=True, exist_ok=True)` for the page's parent directory before the
atomic write. Creating `w.md` alone never creates `w/`; creating `w/Child` does.

### 2. CreatePage service validates before writing

`CreatePage.execute(parent, name)` scans the tree, builds the target slug, and:

- requires the parent to be a directory or an existing page namespace,
- refuses a case-insensitive page collision,
- refuses an exact directory collision,
- creates the page with `Page.create` and writes it through `create_page`.

`CollisionError` and `FileNotFoundError` carry the user-facing reasons.

### 3. Dialog structure

`Adw.Dialog` contains an `Adw.ToolbarView` with a `Gtk.HeaderBar` holding
Cancel (start) and Create (end, suggested). The content is a vertical box with:

- a `Gtk.Entry` for the page name,
- an `Adw.ComboRow` for the location (Wiki Folder plus sections and the current
  page namespace when creating a child),
- a dim path preview,
- an error label.

The name entry receives focus. Return creates when valid. Escape and Cancel
close the dialog.

### 4. Positive validation

Every name or location change revalidates. `PageName` rejects names with
spaces, slashes, or non-NFC text. A case-insensitive lookup over the sidebar
node keys rejects collisions. Create stays insensitive until the name is valid
and unique.

### 5. Create and reload

Creating closes the dialog, calls `set_vault` to rescan, finds the new node,
navigates to it, and calls `start_editing`. A "Page Created" toast confirms the
operation. A failed write leaves the dialog open with the error label.

### 6. Actions

`win.new-page` opens the dialog with the current section preselected and is
bound to `Ctrl+N`. `win.new-child-page` opens it with the current page
namespace added to the location list and preselected.

## Risks / Trade-offs

- **Full rescan after create** → Simple correctness; the vault is small.
- **Location list includes a page namespace only for child creation** → Keeps
  the common New Page picker limited to sections.
- **Case-insensitive collision check uses sidebar keys** → Matches the
  scanner's collision behavior for the current tree.
- **Dialog is rebuilt each time** → Current vault state is always reflected.

## Migration Plan

No data migration. Additive service, repository method, and UI.
