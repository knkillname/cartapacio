# Spec Delta

## MODIFIED Requirements

### Requirement: Open external links with the system handler
Inline Markdown links with `http`, `https`, or `mailto` destinations MUST open through the system default handler via an allowlisting opener adapter while the current note stays open in the application. All other schemes (`file:`, `javascript:`, `data:`, `blob:`, `vbscript:`, custom schemes) and malformed/control-character URLs MUST be rejected with a toast.

#### Scenario: Web and email links
- **WHEN** the user activates an `https://example.com` or `mailto:user@example.com` Markdown link in Read view
- **THEN** the system default application handles the destination and the open note stays unchanged

#### Scenario: External handler failure
- **WHEN** the system handler cannot launch the external destination
- **THEN** a brief toast error is shown and the open note stays unchanged

### Requirement: Open asset links with the system handler
A relative Markdown link whose destination resolves to an existing non-note file inside the notebook, including a `.md` file without the Cartapacio marker, MUST open with the operating system default handler only after canonical containment, symlink rejection, and executable/launcher extension or permission checks, and MUST NOT be parsed, edited, or rewritten as a note. Launcher failure or denied unsafe targets MUST show a brief toast and keep the current page open.

#### Scenario: Markdown file without marker opens with the system handler
- **WHEN** a page contains a relative link to `assets/notes.md` and that file lacks a valid Cartapacio marker header
- **THEN** the system default handler opens `notes.md` and the file is not treated as a page

#### Scenario: Other asset link opens with the system handler
- **WHEN** a page links to an existing relative asset such as `X/report.pdf`
- **THEN** the operating system default handler opens that file

#### Scenario: System handler failure shows feedback
- **WHEN** the system handler cannot launch the linked asset
- **THEN** a brief toast error is shown and the current page remains open

## ADDED Requirements

### Requirement: Reject unsafe external and asset targets
Link activation MUST reject schemes outside `http`, `https`, and `mailto`, paths crossing symlinks or escaping the canonical notebook root, and executable/launcher assets (`.desktop`, `.app`, `.command`, `.sh`, `.bash`, `.zsh`, `.run`, `.AppImage`, `.exe`, `.bat`, `.cmd`, `.ps1`, `.url`, `.webloc`, `.lnk`, `.jar` or executable permission bits) with a concise toast, never invoking a shell, browser, or file handler for them.

#### Scenario: Unsafe scheme is blocked
- **WHEN** a note link uses `file:///etc/passwd`, `javascript:alert(1)`, `data:`, or a custom scheme
- **THEN** no handler is invoked, no file is read or created, and a toast reports the unsupported link

#### Scenario: Executable asset is blocked
- **WHEN** a note links to an existing executable or launcher file inside the notebook
- **THEN** the opener rejects the target with a toast and leaves the current page open

#### Scenario: Symlinked or escaping asset is blocked
- **WHEN** a relative asset destination crosses a symlink or resolves outside the canonical notebook root
- **THEN** the opener rejects the target without opening or modifying any file
