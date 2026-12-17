# Proposal

## Why

The Contents side panel always reopens expanded after restarting Cartapacio, even when the user deliberately collapsed it. The shell also diverges from standard GNOME HIG behavior in several places: Contents lacks the F9 shortcut and overlays too late, standard window and properties shortcuts are missing, labelled controls lack access keys, and some interface text does not follow HIG punctuation and ellipsis conventions.

## What Changes

- Persist the user's Contents side panel visibility in the app-wide `state.conf` file as a new `toc_open` boolean key that defaults to `true` when missing or malformed.
- Restore the persisted visibility when the main window starts and update it immediately whenever the user toggles visibility through the header `Table of Contents` button or F9.
- Add the standard F9 shortcut to toggle the Contents utility pane when the header control is available, advertise it in the tooltip, and leave it inactive in Edit view, headingless pages, the Tasks view, or when the `toc` capability is disabled.
- Give Contents its own adaptive overlay breakpoint so it overlays the Read content at or below `900sp`, before the left sidebar collapses at `720sp`, preserving a usable reading width at medium window sizes.
- Add the standard `Ctrl+Q` quit and `Ctrl+W` close-window shortcuts through the normal window-close path, flushing pending page edits and saving application state before exiting; a failed flush keeps the window open.
- Add the standard `Alt+Return` shortcut to open Properties for the current page in the same contexts as the Page Menu.
- Provide GNOME access keys for labelled controls beyond menus, using unique mnemonics per surface and keeping explicit accessible names free of mnemonic markers.
- Reduce content header bar density by removing the duplicate `Open Notebook` button (keeping the action in Main Menu, `Ctrl+O`, and the no-notebook placeholder), hiding `New Page` when no notebook is open, and grouping the remaining contextual controls with `spacer` separators.
- Normalize visible interface writing to HIG conventions: typographic apostrophes (`’`), ellipses only for actions that require further input (`Notebook Settings` and `Today’s Journal` replace `Notebook Settings…` and `Today's Journal`), and no trailing periods on headings, descriptions, or single-sentence messages.
- Keep visibility changes caused only by UI conditions — Edit view, pages without headings, a disabled `toc` capability, or the Tasks view — transient so they never overwrite the user's stored preference.
- Keep the libadwaita split views with automatic, non-draggable widths and the Read/Edit maximum content widths, matching GNOME HIG adaptive-layout guidance.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `page-toc`: Add persisted panel visibility, the F9 toggle shortcut, and an earlier adaptive overlay breakpoint while preserving transient hiding in Edit view, headingless pages, and disabled capability states.
- `notebook-interface`: Add standard quit, close, and Properties shortcuts, access keys for labelled controls, HIG interface-text conventions, and reduced contextual header bar density with grouped controls; update the primary menu labels for typographic punctuation and non-action ellipsis rules.
- `notebook-configuration`: Rename the settings dialog label from `Notebook Settings…` to `Notebook Settings`.
- `journal`: Update the journal shortcut action label to `Today’s Journal`.
- `shell-plugins`: Update the journal plugin entry-point label to `Today’s Journal`.

## Impact

- `src/storage/state.rs`: add the persisted `toc_open` field, serialization, parsing, defaults, and round-trip tests.
- `src/app/mod.rs`, `src/app/shell.rs`, `src/app/connections.rs`, `src/app/widgets.rs`, `src/app/manage.rs`, `src/app/dialogs/**`, and `src/app/plugins/**`: restore the persisted state, add the F9/Ctrl+Q/Ctrl+W/Alt+Return actions and accelerators, update the toggle tooltip, split adaptive breakpoints, remove the duplicate header Open action, hide New Page without a notebook, group header controls with spacers, add access keys, and normalize visible writing.
- `docs/user-guide/table-of-contents.md`, `docs/user-guide/notebooks.md`, `docs/user-guide/reading-and-editing.md`, `docs/user-guide/managing-pages.md`, `docs/user-guide/journal.md`, `docs/user-guide/preferences-and-plugins.md`, `docs/user-guide/tasks.md`, and `docs/development/manual-ui-verification.md`: document persisted visibility, new shortcuts, access keys, writing conventions, adaptive overlay behavior, and the deliberate automatic non-draggable widths.
- Tests and documentation checks that assert exact menu labels and user-facing strings are updated with the typographic and ellipsis changes.
- No changes to notebook files, page content, capability preferences, read/edit width tokens, or external dependencies.
