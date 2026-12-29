# markdown-links Specification

## Purpose
Resolves strict inline Markdown links between notebook notes with HIG pointer, keyboard, and browsing behavior, opens external links, and keeps relative note links valid when notes are renamed or moved.

## Requirements

### Requirement: Follow internal Markdown note links
An inline Markdown link whose destination is a relative `.md` path MUST resolve inside the notebook and open the target page in Read view when activated in Read view, including a pending page whose sibling `.md` file does not exist yet, which opens in Edit view as a draft.

#### Scenario: Link in the same folder
- **WHEN** a page contains `[Other](other.md)` with a valid Cartapacio marker and the user activates that link in Read view
- **THEN** `other.md` opens in Read view in the content area and its sidebar row is shown as active

#### Scenario: Link through nested folders
- **WHEN** a page at `notes/a.md` contains `[Parent](../parent.md)` and the user activates that link
- **THEN** the page at `parent.md` in the notebook root opens in Read view

#### Scenario: Link to an implicit directory page
- **WHEN** a page contains `[Projects](projects.md)`, the `projects/` pending page folder exists with pages beneath it, and `projects.md` does not
- **THEN** the `Projects` pending page opens in Edit view as an editable draft without creating `projects.md`

### Requirement: Reject missing or escaping targets
When an internal Markdown link resolves outside the notebook root, targets an ignored folder, or points to a missing non-Markdown asset destination, the application MUST show a brief toast error and keep the current page open. Missing `.md` page links open drafts and existing non-note assets open through the system handler.

#### Scenario: Escaping target
- **WHEN** the user activates a relative link that resolves outside the notebook root
- **THEN** a toast error is shown, no external file is opened, and the current page remains open

#### Scenario: Missing target
- **WHEN** the user activates a relative link to a non-Markdown asset that does not exist or whose target lies inside a configured ignored folder
- **THEN** a toast error is shown, no file is created, and ignored files are not opened or modified

### Requirement: Open external links with the system handler
Inline Markdown links with `http`, `https`, or `mailto` destinations MUST open through the system default handler via an allowlisting opener adapter while the current note stays open in the application. All other schemes (`file:`, `javascript:`, `data:`, `blob:`, `vbscript:`, custom schemes) and malformed/control-character URLs MUST be rejected with a toast.

#### Scenario: Web and email links
- **WHEN** the user activates an `https://example.com` or `mailto:user@example.com` Markdown link in Read view
- **THEN** the system default application handles the destination and the open note stays unchanged

#### Scenario: External handler failure
- **WHEN** the system handler cannot launch the external destination
- **THEN** a brief toast error is shown and the open note stays unchanged

### Requirement: Only Markdown links are interactive
CamelCase words and other plain text MUST remain non-interactive in Read view. When the GitHub Markdown plugin is active, GFM autolink literals for `www.`, `http://`, `https://`, and email addresses MUST be interactive external links using the existing allowlisting opener rules; when the plugin is disabled or unavailable, bare URLs and email addresses MUST remain non-interactive plain text.

#### Scenario: Plain text stays plain
- **WHEN** Read view shows `SomePageName`, or a bare `https://example.com` while the GitHub Markdown plugin is disabled or unavailable, and also a valid Markdown link
- **THEN** only the Markdown link is activatable while the plain text is not

#### Scenario: GFM autolink opens externally
- **WHEN** the GitHub Markdown plugin is active and Read view displays a bare `https://example.com`, `www.example.com`, or email address autolink
- **THEN** the autolink is activatable and opens through the same external-opener allowlist as an explicit Markdown link without changing the note

### Requirement: Accessible link interaction
Links in Read view MUST be activatable by a single pointer click or by pressing Return when the text cursor is on the link, MUST always be visibly underlined so color is not the only cue, and MUST show a tooltip with the destination.

#### Scenario: Pointer activation
- **WHEN** the user single-clicks a Markdown link in Read view
- **THEN** the link is activated and pointer hover over the link shows the pointer cursor

#### Scenario: Keyboard activation
- **WHEN** the user moves the text cursor onto a link in Read view and presses Return
- **THEN** the link is activated without requiring pointer input

#### Scenario: Underline and destination tooltip
- **WHEN** a Markdown link is displayed in Read view
- **THEN** it is underlined independent of color and reveals its destination in a tooltip

### Requirement: Browse internal link history
Following an internal link MUST record the previous note in navigation history; when history is available, Back and Forward controls MUST appear at the leading position of the header bar with accessible names and tooltips `Back` and `Forward`, and `Alt+←` and `Alt+→` MUST perform the same actions.

#### Scenario: Back returns to previous note
- **WHEN** the user opens note A, follows an internal link to note B, and activates Back or presses `Alt+←`
- **THEN** note A opens and Forward becomes available

#### Scenario: Forward returns to linked note
- **WHEN** the user has gone back from note B to note A and activates Forward or presses `Alt+→`
- **THEN** note B opens again

#### Scenario: Header controls expose standard labels
- **WHEN** Back and Forward controls are shown in the header bar
- **THEN** each has an accessible name and header-capitalized tooltip matching `Back` or `Forward` and is keyboard-operable

### Requirement: Rewrite links on rename or move
After a page is successfully renamed or moved, relative `.md` destinations in inline Markdown links of all other pages that resolved to the old page path or any moved descendant path MUST be rewritten to the corresponding new relative path.

#### Scenario: Rename updates referencing notes
- **WHEN** `a.md` contains `[B](b.md)` and page `b.md` is renamed to `beta.md`
- **THEN** `a.md` now contains a link to `beta.md`

#### Scenario: Move updates relative paths
- **WHEN** `notes/c.md` contains `[B](../b.md)` and page `b.md` moves to `archive/b.md`
- **THEN** `notes/c.md` now links to `../archive/b.md`

#### Scenario: Parent page rename updates descendant links
- **WHEN** `a.md` contains `[Plan](projects/plan.md)` and page `Projects` is renamed so its content and subpages move under `work.md` and `work/`
- **THEN** `a.md` now links to `work/plan.md`

#### Scenario: Implicit parent rename updates links
- **WHEN** `a.md` contains `[Projects](projects.md)` and the pending `projects/` page is renamed to `work/`
- **THEN** `a.md` now links to `work.md`

### Requirement: Preserve link label and formatting when rewriting
Rewriting MUST change only the destination path of the affected inline link, preserving its label, optional title, surrounding Markdown, and all unrelated bytes in the note body.

#### Scenario: Titled link rewrite
- **WHEN** a note contains `[B](b.md "Note B")` and `b.md` moves to `archive/b.md`
- **THEN** the link becomes `[B](archive/b.md "Note B")` and every other byte of the note body is unchanged

### Requirement: Leave unrelated links untouched
External links, links to unaffected notes, broken links, and plain text MUST NOT be modified when other notes are renamed or moved.

#### Scenario: Unrelated content is preserved
- **WHEN** a note contains an external link, a link to another note, and a broken relative link while a different note moves
- **THEN** those links remain byte-for-byte unchanged

### Requirement: Report rewrite failures safely
If updating a referencing note fails, the application MUST show an error and leave that referencing note unchanged while the rename or move remains applied.

#### Scenario: Referencing note cannot be written
- **WHEN** a referencing note cannot be written during link rewriting
- **THEN** an error identifying the failure is shown and that referencing note keeps its previous content

### Requirement: Open missing page links as drafts
An internal relative `.md` link that resolves safely inside the notebook, is not ignored, and points to no existing file or pending page MUST open an editable Edit draft for the target page. The draft MUST NOT create any file until modified and saved; saving then writes the target path with managed marker front matter.

#### Scenario: Missing page link opens a draft without creating a file
- **WHEN** a page contains `[New idea](new-idea.md)` and `new-idea.md` does not exist
- **THEN** Edit view opens a draft titled from the link label or destination stem and no file is created

#### Scenario: Saving the modified draft creates the linked page
- **WHEN** the user edits the opened draft and saves it with Done or `Ctrl+S`
- **THEN** `new-idea.md` is written at the linked path with managed front matter and a valid `mime` marker

#### Scenario: Leaving the draft unedited writes nothing
- **WHEN** a missing page link is opened and the user leaves the draft without modifying it
- **THEN** no file or directory is created for the target page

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

### Requirement: Render broken and pending link states
Read view MUST distinguish available links from unresolved links with a broken-link semantic color and a non-color underline cue while available links remain visibly underlined. Pending `.md` destinations, missing assets, escaping destinations, and ignored targets are broken; tooltips and accessible descriptions identify the state, and pending `.md` links remain activatable to open drafts.

#### Scenario: Available link uses normal link styling
- **WHEN** Read view displays a link to an existing marker-valid page, an existing asset, or a valid external scheme
- **THEN** the link uses the available link color and normal underline styling

#### Scenario: Pending page link is marked broken but remains activatable
- **WHEN** Read view displays a relative link to a missing `.md` page
- **THEN** the link uses broken-link styling and activating it opens the target draft

#### Scenario: Missing asset or escaping link is marked broken
- **WHEN** Read view displays a link to a missing asset, an ignored target, or a destination escaping the notebook
- **THEN** the link is styled as broken and activating it shows a toast error without creating or opening files

#### Scenario: Broken state is not conveyed by color alone
- **WHEN** Read view renders available and broken links, including in high-contrast mode
- **THEN** broken links keep a distinct non-color underline cue and expose destination and state through tooltip or accessible description

### Requirement: Rewrite asset destinations in moved page bundles
After a page is renamed or moved, relative destinations in inline links and images of all pages, including the renamed or moved page's own body, that resolved to a file inside the moved page bundle MUST be rewritten to the corresponding new relative path.

#### Scenario: Rename rewrites asset links inside the renamed page
- **WHEN** `Projects.md` contains `![Diagram](Projects/diagram.svg)` and `Projects` is renamed to `Work`
- **THEN** the image destination in `Work.md` is rewritten to `Work/diagram.svg`

#### Scenario: Move rewrites referencing asset links
- **WHEN** `home.md` contains `![Logo](Projects/logo.png)` and page `Projects` moves to `archive/Projects`
- **THEN** `home.md` now references `archive/Projects/logo.png`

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
