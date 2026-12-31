# Design

## Context

`ElectronOpener.openNotebookAsset` currently validates folder assets with `resolveValidatedAsset` and archive assets with storage checks, but `isBlockedAsset` rejects launcher extensions and executable modes. Archive assets are extracted to private 0700/0600 temp files. `ResourcesView.vue` renders each resource as a button whose single click calls `resources.openResource`, and there is no action to open the page bundle directory. The host already owns `shell.openPath` through the allowlisted opener adapter, and workspace records expose container kind, root, and storage.

## Goals / Non-Goals

**Goals:**
- Add a toolbar action that opens the current page's bundle directory with the OS file manager for folder notebooks, disabled with an accessible explanation in `.zip` notebooks.
- Make double-click and Enter/Space open every regular resource file through the OS default handler, with single click selecting.
- Remove extension/executable blocklists while preserving path containment, symlink, archive safety, temp cleanup, and toast failure handling.
- Keep controls localized, keyboard accessible, and testable on Linux without a real OS handler.

**Non-Goals:**
- No embedded PDF/text/shell viewers, no Cartapacio file associations, and no change to the archive format.
- No allowing symlink traversal or hidden/escaping paths; archive extraction stays private and non-executable.
- No change to Read-view image rendering or the custom asset protocol.

## Decisions

### Opener API adds a validated folder resources-directory operation

Extend `Opener` with `openNotebookResourcesDirectory(workspaceId, basePath)`, implement it in `ElectronOpener`, and register an authorized IPC channel `opener:open-resources-directory`. Folder workspaces resolve `<root>/<basePath>/` using a new directory validator derived from `resolveValidatedAsset` (canonical realpath, no hidden/escaping/symlink components, must be a directory) and call `shell.openPath(directory)`. The page `basePath` is the bundle directory path (`Projects/Plan` -> `Projects/Plan/`), matching the existing bundle ownership rule. Missing/unsafe folder bundles show a toast and create nothing.

Archive workspaces are explicitly unsupported for this action: the renderer detects `.zip` notebooks from the snapshot root path and disables the `Open Resources Directory` button with a localized accessible explanation; `ElectronOpener.openNotebookResourcesDirectory` also rejects archive workspaces defensively without extracting or writing temporary directories. Archive resource files still open individually through the existing private temp-file extraction path.

### UI selection versus activation

Resource entries keep a stable selected/active state; single click selects/focuses without launching the OS handler. Double-click triggers `openResource`. Keyboard Enter/Space on the focused resource triggers `openResource`, preserving keyboard-only operation; the store exposes `selectedFilePath`, entries set `aria-current="true"` when selected, and a non-color selected bar/weight plus focus ring keeps grid and list views accessible without rewriting the list into a listbox. Rename/Delete buttons stop propagation so they do not change selection or open files. The toolbar gains a localized `Open Resources Directory` button next to `Add…` and presentation controls, with an accessible name/tooltip, disabled state and `aria-description` explanation in `.zip` notebooks, and failure feedback via the existing toast system. New strings are added to all five shipped catalogs.

### Trust the OS handler for every regular file

Remove the `BLOCKED_EXTENSIONS` and executable-mode classification from folder asset opening and archive asset opening. Keep `validateRelPath`, canonical root containment, symlink component rejection, regular-file checks, and archive path/entry validation. Folder files are passed unchanged to the OS handler so the OS decides according to user associations and permissions; archive files are still extracted to non-executable `0600` temp files (never preserving execute bits) and handed to the OS handler by path/association. Launch failures, missing targets, and rejected unsafe paths still produce a brief localized toast and leave the page/resources unchanged.

```mermaid
sequenceDiagram
  actor User
  participant Explorer as ResourcesView
  participant Store as resources store
  participant IPC as IPC opener
  participant Host as ElectronOpener
  participant OS as OS default handler
  User->>Explorer: Double-click resource (or Enter/Space)
  Explorer->>Store: openResource(resource)
  Store->>IPC: opener:open-asset { path }
  IPC->>Host: openNotebookAsset(workspaceId, path)
  Host->>Host: validate containment and symlink, extract safe temp bytes for .zip
  Host->>OS: shell.openPath(file or temp file)
  OS-->>Host: empty string or failure message
  alt success
    Host-->>Explorer: opened
  else failure or rejection
    Host-->>Explorer: error
    Explorer-->>User: toast error, page and resources unchanged
  end
  User->>Explorer: Open Resources Directory (folder notebook)
  Explorer->>Store: openResourcesFolder()
  Store->>IPC: opener:open-resources-directory { basePath }
  IPC->>Host: openNotebookResourcesDirectory(workspaceId, basePath)
  Host->>OS: shell.openPath(real bundle directory)
  Note over Explorer,Store: ZIP notebooks disable the action with an accessible explanation
```

```mermaid
classDiagram
  class Opener {
    <<port>>
    +openExternal(url)
    +openNotebookAsset(workspaceId, rel)
    +openNotebookResourcesDirectory(workspaceId, basePath)
  }
  class ElectronOpener {
    +openNotebookAsset()
    +openNotebookResourcesDirectory()
    -cleanupWorkspace()
    -sweepStale()
  }
  class ResourcesStore {
    +openResource(resource)
    +openResourcesFolder()
  }
  class ResourcesView {
    +singleClickSelect()
    +doubleClickOpen()
    +keyboardOpen()
    +openResourcesFolderAction()
  }
  Opener <|.. ElectronOpener
  ResourcesView --> ResourcesStore
  ResourcesStore --> Opener : IPC opener channels
```

## GNOME HIG compliance analysis

This change touches `ResourcesView.vue`, so it must follow Cartapacio's GNOME HIG / Adwaita-inspired conventions in addition to the opener contracts.

| HIG area | Planned compliance | Verification |
| --- | --- | --- |
| Action hierarchy and placement | Add `Open Resources Directory` as a secondary toolbar action using the existing `cp-icon-button` / `cp-button` primitives and Adwaita CSS tokens, with a folder symbolic icon and no suggested/blue styling competing with `Add…`. Place it in the existing toolbar action group beside `Add…` and presentation controls, keeping the calm Read/Resources density and allowing wrapping/clipping avoidance at narrow widths and large text. In `.zip` notebooks render it as an insensitive disabled control with a localized accessible explanation. | Component tests for toolbar order, labels, icon/tooltip, disabled ZIP state, narrow layout tokens; manual width/large-text check |
| Writing conventions | Use header capitalization for the control, tooltip, and accessible name: `Open Resources Directory`; omit an ellipsis because activation is immediate. Use sentence capitalization for explanatory/toast text, complete localized strings in all five catalogs, typographic apostrophes, and no trailing periods on single-sentence messages. | PO/POT catalog check, localized component tests, manual copy review |
| Selection and activation | Follow HIG selectable-item behavior: single click selects/focuses with a visible selected state using non-color cues (surface/border/weight) plus focus ring, while double-click is a shortcut for the primary activation. Enter/Space on the focused item is required for keyboard users, so the action is never pointer/double-click-only. Rename/Delete stop propagation and keep their own focus behavior. Expose selection state via `aria-current` and a non-color selected cue plus logical focus order in both grid and list presentations. | Component tests for click, dblclick, keydown Enter/Space, selection state, and action propagation |
| Keyboard and focus order | Keep the toolbar action reachable in logical Tab order, preserve visible focus indicators on the action and resource entries, avoid new global shortcuts, and retain focus/return behavior when an OS handler opens externally. Accessible names stay free of mnemonic markers; no hover-only or context-menu-only path is introduced. | Keyboard-only component tests; manual Tab/Enter/Space/Menu checks on the host |
| Feedback and errors | Missing bundles, unsafe paths, and OS handler failures use the existing non-modal `ToastHost` live-region toasts with error styling, complete localized messages, no raw absolute paths, and unchanged page/resources state. Do not use modal alerts for recoverable launch failures; show busy/disabled state only while a launch request is in flight if needed to prevent duplicate launches. | Store/component error-toast tests, live-region assertions, manual screen-reader/visual check |
| Visual accessibility and states | Derive selected, hover, focus, disabled/busy, and error visuals from existing light/dark/high-contrast CSS tokens; do not rely on color alone, preserve thumbnail/icon contrast, and keep comfortable click targets. No new motion is required; any transition respects reduced-motion/theme behavior already provided by the token system. | High-contrast/large-text component CSS assertions and manual host inspection |
| Platform conventions | Delegate folder directory opening to the OS file manager and file/archive temp-file opening to the OS default handler via `shell.openPath`; disable the directory action in `.zip` notebooks rather than pretending an archive directory exists, and never claim Cartapacio is the OS file association handler. | Injected opener tests asserting the exact absolute path handed to `openPath` and archive rejection; host Smoke/manual OS-handler check |

## Risks / Trade-offs

- [Removing extension/executable blocklists increases trust in OS file associations] → Keep strict path containment, symlink rejection, archive entry validation, non-executable private temp extraction, and explicit OS-handler failure feedback; document that launch behavior follows the OS/user configuration.
- [Users expect the resources directory action to work inside archives] → Keep the toolbar button visible but disabled in `.zip` notebooks with a localized accessible explanation, while individual archive resources still open from managed private temp files with existing cleanup.
- [Double-click and single-click selection can conflict with keyboard activation] → Keep explicit click/dblclick/keydown handlers, stop propagation on Rename/Delete, and cover pointer and keyboard paths in component tests.
- [Opening a directory on Windows/macOS/Linux differs by OS] → Route everything through the existing injected `openPath` adapter so tests assert the requested absolute path and real OS behavior stays OS-owned.
