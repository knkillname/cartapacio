# Proposal

## Why

The Resource Explorer can open individual assets, but users cannot open the current page's resources directory in their operating system file manager, forcing them to find the bundle folder manually. It also rejects files by extension or executable mode before handing them to the OS, even though choosing the default handler is the operating system's responsibility. Users expect double-clicking any resource to open it with their configured OS application.

## What Changes

- Add a localized `Open Resources Directory` action to the Resource Explorer toolbar that opens the current page's bundle directory with the OS default file manager in folder notebooks.
- In `.zip` notebooks, disable the action with an accessible localized explanation instead of extracting or opening a temporary directory. For folder notebooks, open the validated real page bundle directory; missing or unsafe bundles report a toast and write nothing.
- Change Resource Explorer activation so single click selects/focuses a resource without opening it, while double-click (and Enter/Space keyboard activation) opens any regular resource file through the OS default handler.
- Remove Cartapacio's extension/launcher/executable-mode blocklist from asset and archive opening; keep canonical containment, hidden/traversal/symlink rejection, regular-file checks, and archive extraction safety (private temporary files remain non-executable and tracked for cleanup).
- Apply Cartapacio's GNOME HIG / Adwaita UI conventions to the changed Resource Explorer: secondary toolbar action with folder icon and header-capitalized tooltip/accessible name, selectable entries with visible non-color selection and focus states, keyboard-required activation, HIG writing conventions, non-modal live-region feedback, and high-contrast/large-text support.
- Update i18n catalogs, Resource Explorer tests, opener/folder/archive tests, documentation, changelog, and verification coverage.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `page-resources`: add the `Open Resources Directory` action for folder notebooks (disabled in `.zip` notebooks), and update system-handler opening to use double-click/Enter/Space for all regular resource files without Cartapacio extension or executable blocklists.

## Impact

- Electron host: `src/electron/main/adapters/opener.ts`, `src/electron/main/index.ts`, `src/core/ports/system.ts`, IPC channel registration.
- Renderer: `src/renderer/src/components/ResourcesView.vue`, `src/renderer/src/stores/resources.ts`, icons/i18n strings.
- Localization: `po/cartapacio.pot` and all shipped catalogs.
- Tests and docs: resource component/store tests, opener/archive adapter tests, `docs/user-guide/resources.md`, manual verification notes, and `CHANGELOG.md`.
- No change to notebook storage formats, archive codec validation, or OS handler selection logic owned by the operating system.
