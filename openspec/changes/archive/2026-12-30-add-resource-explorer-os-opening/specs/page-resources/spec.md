# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
