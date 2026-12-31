# page-resources Specification

## Purpose

Defines page-owned resource bundles, discoverable and manageable assets, native supported image presentation, and the temporary Resource Explorer view.

## Requirements

### Requirement: Page resource bundle ownership
A page `X` MUST own sibling directory `X/` as its resource bundle; a pending page MUST own its directory as its bundle until its content file is created. Every file under a bundle MUST belong to its owner as an asset unless it is a valid Cartapacio `.md` subpage or inside that subpage's own bundle; folders inside a bundle without pages MUST be transparent asset folders owned by that page.

#### Scenario: Direct bundle file is a page asset
- **WHEN** `X.md` is a valid Cartapacio page and `X/foo.jpg` exists
- **THEN** `foo.jpg` is a managed asset of page `X`

#### Scenario: Nested asset folder belongs to the owning page
- **WHEN** `X/diagrams/flow.svg` exists and no page defines `diagrams`
- **THEN** `flow.svg` is an asset of `X` shown with bundle-relative path `diagrams/flow.svg`

#### Scenario: Non-Cartapacio Markdown inside a bundle is an asset
- **WHEN** `X/notes.md` lacks a valid Cartapacio marker header
- **THEN** `notes.md` is an asset of `X`, not a subpage

#### Scenario: Subpage owns its own bundle
- **WHEN** `X/Plan.md` has a valid Cartapacio header and `X/Plan/budget.csv` exists
- **THEN** `budget.csv` is an asset of page `Plan`, not of page `X`

### Requirement: Files outside page bundles remain unmanaged
Files that are not inside any page bundle MUST NOT be treated as page resources, MUST NOT appear in the Resource Explorer or page tree, and MUST remain untouched on disk.

#### Scenario: Loose file beside a root page
- **WHEN** `X.md` exists at the notebook root and `X.jpg` exists beside it outside `X/`
- **THEN** `X.jpg` is not a managed resource of `X` and is not listed in the explorer

#### Scenario: Asset-only folder outside a page bundle
- **WHEN** the notebook root contains `pictures/` with images and no Cartapacio pages beneath it
- **THEN** `pictures/` and its files are unmanaged and are not listed in the page tree or any explorer

### Requirement: Resource Explorer mode
The application MUST provide a temporary `Resources` mode for an open page, toggled from the header beside Read and Edit, that replaces the main content area with the page's resource explorer. Toggling it again or navigating to another page returns to Read view; Edit remains available and Done returns to Read.

#### Scenario: Header toggle opens Resources from Read
- **WHEN** a page is open in Read view and the user activates the `Resources` header control
- **THEN** the main content area shows the page's Resource Explorer and the control exposes its pressed state

#### Scenario: Toggling Resources returns to Read
- **WHEN** the Resource Explorer is active and the user activates the `Resources` toggle again
- **THEN** the main content area returns to Read view for the same page

#### Scenario: Navigation leaves Resources mode
- **WHEN** the Resource Explorer is active and the user opens another page from the sidebar, history, link, or task
- **THEN** the newly opened page appears in Read view rather than keeping Resources mode

#### Scenario: Resources toggle is accessible
- **WHEN** the Resources header control is inspected and operated with the keyboard
- **THEN** it exposes an accessible name, tooltip, pressed state, and is reachable in logical focus order

### Requirement: Resource Explorer listing
The Resources view MUST list only the open page's managed assets, preserve bundle-relative paths, offer grid and list presentations, show thumbnails for supported images and symbolic icons for other assets, and order entries deterministically.

#### Scenario: Lists only the open page assets
- **WHEN** page `X` has assets in `X/` while subpage `Plan` has assets in `X/Plan/`
- **THEN** the explorer for `X` lists only `X`'s assets and excludes `Plan.md` and `Plan`'s assets

#### Scenario: Nested asset paths remain visible
- **WHEN** page `X` owns `X/diagrams/flow.svg`
- **THEN** the explorer lists the asset with a readable bundle-relative path or filename context

#### Scenario: Supported images show thumbnails
- **WHEN** the explorer lists a supported image asset and a non-image asset
- **THEN** the image shows a thumbnail while the other asset shows a symbolic icon

#### Scenario: Grid and list presentations are available
- **WHEN** the user switches the explorer between grid and list presentations
- **THEN** the same asset entries remain available and keyboard-activatable in both presentations

### Requirement: Resource Explorer empty state and accessibility
When the open page has no assets, the Resources view MUST show a symbolic placeholder with a heading, guidance, and an `Add…` action. Resource entries, view controls, and actions MUST expose accessible names, keyboard operation, logical focus order, and remain readable with large text and high contrast.

#### Scenario: Empty page shows guidance
- **WHEN** a page with no assets is shown in Resources mode
- **THEN** the explorer shows an empty placeholder explaining there are no resources and offers `Add…`

#### Scenario: Keyboard can operate the explorer
- **WHEN** the user navigates the explorer with Tab, arrow keys, Return, and Space
- **THEN** view controls, asset entries, and asset actions are reachable and activatable without a pointer

#### Scenario: High contrast and large text remain usable
- **WHEN** high-contrast mode or large text is enabled in Resources mode
- **THEN** labels, icons, thumbnails, focus indicators, and action controls remain readable and distinguishable without relying on color alone

### Requirement: Add resources to a page bundle
An `Add…` action in the Resource Explorer MUST open a file chooser and copy selected files into the open page's bundle, creating the bundle directory lazily and choosing collision-safe names without overwriting existing files. Adding an asset to a pending page draft MUST materialize its marker note file before or atomically with the asset write.

#### Scenario: Adding a file copies it into the bundle
- **WHEN** the user activates `Add…` for page `X` and chooses `photo.jpg`
- **THEN** `X/photo.jpg` is created and listed in the explorer while the original file is left unchanged

#### Scenario: Adding a colliding filename chooses a free name
- **WHEN** `X/photo.jpg` already exists and the user adds another `photo.jpg`
- **THEN** the new file is stored under a free collision-safe name and the existing file is unchanged

#### Scenario: Adding to a pending page materializes the page
- **WHEN** a pending page draft has no `.md` file and the user adds an asset from Resources mode
- **THEN** the page's `.md` file is written with managed front matter and valid `mime` marker and the asset is stored in its bundle

#### Scenario: Canceling the file chooser writes nothing
- **WHEN** the user dismisses the file chooser opened by `Add…`
- **THEN** no asset, folder, or page file is created

### Requirement: Rename a resource
Renaming a resource MUST validate the new name, reject hidden, escaping, or colliding names without overwriting, move the file within the page bundle, and rewrite relative Markdown destinations that resolved to the old asset path. Failed renames MUST leave the original file and references unchanged.

#### Scenario: Rename updates the asset and its Markdown links
- **WHEN** `X.md` links to `X/diagram.svg` and the user renames the asset to `figure.svg`
- **THEN** the file moves to `X/figure.svg` and the relative link in `X.md` is rewritten to the new path

#### Scenario: Rename collision is rejected
- **WHEN** the user renames an asset to a name already used in the same bundle directory
- **THEN** an inline error is shown, the existing file is not overwritten, and the original name is kept

#### Scenario: Failed rename preserves the asset
- **WHEN** moving the renamed asset fails
- **THEN** the original file and its Markdown references remain unchanged and a toast reports the failure

### Requirement: Delete a resource with undo
Deleting a resource MUST remove it from the page bundle and show a `Resource deleted` toast with Undo restoring exact bytes at its original path before the toast closes. With the `trash` plugin active, the snapshot MUST persist in notebook Trash and successful Undo MUST consume that entry; with it inactive, Undo MUST use only an in-memory snapshot discarded when the toast closes. Failed restore MUST show an error and never overwrite another file.

#### Scenario: Delete removes the asset and offers undo
- **WHEN** the user deletes an asset from the Resource Explorer
- **THEN** the file is removed, the explorer updates, and a `Resource deleted` toast with `Undo` appears

#### Scenario: Active plugin persists the deleted resource
- **WHEN** the `trash` plugin is active and the user deletes a resource
- **THEN** the exact bytes are stored under `.cartapacio/trash/entries/<id>/` before removal, and a successful Undo removes that Trash entry

#### Scenario: Inactive plugin uses memory-only undo
- **WHEN** the `trash` plugin is inactive and the user deletes a resource
- **THEN** no `.cartapacio/trash/` entry is written, Undo before the toast closes restores exact bytes, and dismissing or expiring the toast discards the snapshot permanently

#### Scenario: Undo restores the exact resource
- **WHEN** the user activates `Undo` before the deletion toast closes
- **THEN** the file is restored at its original path with identical bytes

#### Scenario: Undo conflict does not overwrite
- **WHEN** the original path is occupied when the user activates `Undo`
- **THEN** an error is shown and the occupying file is left unchanged

### Requirement: Open resources with the system handler
Single click MUST select a resource without opening it. Double-clicking a resource, or pressing Enter/Space on it, MUST open the file with the OS default handler without parsing, rendering, or rewriting it as a note. Cartapacio MUST validate canonical containment and reject hidden, escaping, missing, or symlinked paths, but MUST NOT reject files by extension, launcher type, or executable bit. Handler failure MUST show a brief toast and leave the page and resources unchanged.

#### Scenario: Explorer activation opens the system handler
- **WHEN** the user double-clicks or keyboard-activates a resource entry such as a PDF, text file, extensionless file, launcher-like file, or executable file in the Resource Explorer
- **THEN** the operating system default handler opens that file without Cartapacio parsing, rendering, or rewriting it and without rejecting it by extension or executable mode

#### Scenario: Keyboard activation opens with the OS handler
- **WHEN** the user focuses a resource entry and presses Enter or Space
- **THEN** the operating system default handler opens that file and the current page and resources remain open

#### Scenario: Single click selects without opening
- **WHEN** the user single-clicks a resource entry
- **THEN** the entry becomes selected or focused and no OS handler is launched

#### Scenario: Unsafe target is rejected
- **WHEN** a resource path is hidden, escapes the notebook, is missing, or crosses a symlink
- **THEN** a brief toast error appears, no OS handler is launched, and the page and resources remain unchanged

#### Scenario: System handler failure shows feedback
- **WHEN** opening a resource with the system handler fails
- **THEN** a brief toast error appears and the current page remains open

### Requirement: Render supported image assets in Read view
Read view MUST render relative CommonMark image destinations that resolve safely to existing supported image assets inside the notebook (PNG, JPEG, GIF, SVG, and WebP when available) within the content flow, fitted to the reading width, with alt text exposed as accessible label and description and without network fetches. Electron MUST serve validated images through a canonical-containment-checked custom protocol or local blob URLs, never a generic `file://` exposure.

#### Scenario: Relative image asset renders in Read view
- **WHEN** a page contains `![Diagram](X/diagram.png)` and the image asset exists inside the notebook
- **THEN** Read view displays the image in the rendered document fitted to the reading column

#### Scenario: Alt text is accessible
- **WHEN** a rendered image has alt text `Diagram`
- **THEN** the image exposes `Diagram` as its accessible label and description

#### Scenario: Remote image is not fetched
- **WHEN** a page contains `![Remote](https://example.com/image.png)`
- **THEN** Read view does not perform a network request and shows fallback content instead of a remote image

### Requirement: Image fallback and path safety
Unsupported, missing, escaping, symlinked, or failed image destinations MUST render a fallback without breaking surrounding content or offsets. Image destinations that escape the notebook or cross symlinks MUST NOT be loaded.

#### Scenario: Missing image falls back safely
- **WHEN** a page references a relative image file that does not exist
- **THEN** Read view shows readable fallback text such as the alt text without failing the document render

#### Scenario: Escaping image is not loaded
- **WHEN** a page references `../../../outside.png` or a path through a symlink
- **THEN** Read view does not load or display the file and shows fallback content

### Requirement: Custom asset protocol containment
Any custom Electron protocol used for notebook images or resources MUST resolve the active workspace once, reject hidden, absolute, traversal, double-encoded, NUL, and symlink path components, verify containment and regular-entry or regular-file status through workspace storage checks, restrict responses to supported raster/vector image types, and return safe errors without exposing absolute paths, archive internals, or allowing directory listing.

#### Scenario: Traversal and symlink protocol requests are rejected
- **WHEN** a renderer requests an asset URL containing `..`, encoded traversal, hidden components, or a path crossing a symlink in a folder notebook
- **THEN** the protocol handler rejects the request without reading the target and returns a safe error

#### Scenario: Archive traversal and reserved paths are rejected
- **WHEN** a renderer requests an archive asset URL containing traversal, encoded traversal, hidden `.cartapacio/`, or a missing entry
- **THEN** the protocol handler rejects the request without returning archive or reserved Trash bytes and returns a safe error

#### Scenario: Non-image protocol target is rejected
- **WHEN** a renderer requests a directory, note, archive, or arbitrary file through the image asset protocol
- **THEN** the handler returns a safe not-found/forbidden response and leaks no file content

### Requirement: Archive resource system-handler opening
Double-clicking or keyboard-activating an archive resource MUST validate path containment and regular-entry status, then open validated bytes extracted to a private managed temporary file with cleanup; Cartapacio MUST NOT reject archive resources by extension or executable mode, and extracted files MUST use restricted permissions (never executable). Failure or rejection MUST show a brief toast and leave the page and archive unchanged.

#### Scenario: Archive resource opens from a managed temporary file
- **WHEN** the user double-clicks or keyboard-activates any valid regular resource in a `.zip` notebook, including executable-like names or modes
- **THEN** validated bytes are extracted with restricted permissions to a collision-safe private temporary file, the OS default handler opens it, cleanup occurs on workspace close, application quit, or a 24-hour stale TTL sweep, and the archive remains unchanged

#### Scenario: Unsafe archive resource is rejected
- **WHEN** an archive resource path is hidden or escaping, missing, or unreadable
- **THEN** a brief toast error appears, no unsafe temporary extraction is kept, and the archive remains unchanged

#### Scenario: Archive system handler failure shows feedback
- **WHEN** opening a valid archive resource with the system handler fails
- **THEN** a brief toast error appears, the temporary file is cleaned up, and the current page remains open

### Requirement: Open page resources directory
The Resource Explorer MUST provide a localized `Open Resources Directory` toolbar action that opens the current page's own bundle directory with the OS default file manager in folder notebooks. In `.zip` notebooks the action MUST be disabled/insensitive with an accessible explanation and MUST NOT extract or open temporary directories. Missing or unsafe folder bundles MUST show a brief toast and create or write nothing.

#### Scenario: Folder notebook opens the real resources directory
- **WHEN** the user activates `Open Resources Directory` for a page whose bundle directory exists in a folder notebook
- **THEN** the validated canonical bundle directory opens in the OS default file manager without modifying notebook files

#### Scenario: ZIP notebook disables the resources directory action
- **WHEN** the active notebook is a `.zip` archive
- **THEN** `Open Resources Directory` is disabled and exposes a localized accessible explanation, no temporary directory is extracted, no IPC launch is requested, and the archive and page remain unchanged

#### Scenario: Missing resources directory shows feedback without writing
- **WHEN** the active page in a folder notebook has no bundle directory
- **THEN** a brief toast appears, no directory or file is created, and the page and resources remain unchanged

#### Scenario: Unsafe bundle cannot be opened
- **WHEN** the resources directory path is hidden, escaping, symlinked, or not a directory
- **THEN** the action shows a brief toast error and leaves the notebook unchanged

#### Scenario: Resources directory action follows HIG accessibility
- **WHEN** the Resource Explorer toolbar is inspected with accessibility tools or operated with the keyboard in high-contrast or large-text mode
- **THEN** `Open Resources Directory` exposes a header-capitalized localized accessible name and tooltip, is reachable and activatable with the keyboard in folder notebooks, exposes a disabled state with explanation in ZIP notebooks, has a visible non-color focus/selection cue, and its failure feedback uses non-modal localized toasts without changing page or resources state
