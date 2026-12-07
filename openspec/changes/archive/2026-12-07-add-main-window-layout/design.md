# Design

## Context

See `proposal.md`. The window currently owns one `Adw.ToolbarView` with a
single status page. Settings already provide size, maximized state, and
`last-vault`; the CLI already parses `--vault`.

## Goals / Non-Goals

- **Goals:** two-pane layout, placeholder stack, vault loading, welcome action,
  sidebar toggle, headers.
- **Non-Goals:** the page tree (Change 17), section overview (Change 18),
  page rendering, search UI, and preferences.

## Decisions

### 1. NavigationSplitView owns both panes

The window content is an `Adw.NavigationSplitView` with two
`Adw.NavigationPage`s. Each page contains an `Adw.ToolbarView` with a
`Adw.HeaderBar`. Sidebar width is bounded to 220–320 px and Adwaita handles
collapse at narrow widths.

A `sidebar-show-symbolic` button in the content header activates
`win.toggle-sidebar`, which flips `show-content`.

### 2. One Gtk.Stack owns placeholder states

The content stack has named children `welcome`, `no-selection`, `section`, and
`page`. `set_vault` selects `no-selection`; `show_section_placeholder` and
`show_page_placeholder` select their states. The welcome state is the default.

### 3. Vault validation stays in the window

`set_vault` accepts only an existing directory, resolves it, updates the
sidebar label and content title, and selects no-selection. An invalid path is
ignored and leaves welcome visible. The application passes
`options.vault` into the window constructor.

### 4. Welcome action opens a folder

The welcome status page has a suggested "Open Folder" button with action
`win.open-folder`. The handler uses `Gtk.FileDialog.select_folder` and loads
the chosen directory through `set_vault`.

### 5. Placeholder accessors for later changes

Public properties expose the split view, stack, placeholders, toggle button,
and vault path. Changes 17 and 18 can replace sidebar content or select the
section/page placeholders without changing this contract.

## Risks / Trade-offs

- **Collapse is delegated to Adwaita** → No custom width math; manual checks
  cover the narrow layout.
- **No tree yet** → The sidebar shows the vault name; Change 17 replaces it.
- **Open Folder dialog is async** → The callback ignores cancellation and
  invalid selections.
- **Placeholder titles are temporary** → Later changes replace their content
  while keeping the state names.

## Migration Plan

No data migration. UI tests that asserted welcome with a valid vault now assert
no-selection.
