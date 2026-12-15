# Spec Delta

## MODIFIED Requirements

### Requirement: Follow internal Markdown note links
An inline Markdown link whose destination is a relative `.md` path MUST resolve inside the notebook and open the target page in the application when activated in Read view, including an implicit directory page whose sibling `.md` file does not exist yet.

#### Scenario: Link in the same folder
- **WHEN** a page contains `[Other](other.md)` and the user activates that link in Read view
- **THEN** `other.md` opens in Read view in the content area and its sidebar row is shown as active

#### Scenario: Link through nested folders
- **WHEN** a page at `notes/a.md` contains `[Parent](../parent.md)` and the user activates that link
- **THEN** the page at `parent.md` in the notebook root opens in Read view

#### Scenario: Link to an implicit directory page
- **WHEN** a page contains `[Projects](projects.md)`, the `projects/` page folder exists, and `projects.md` does not
- **THEN** the `Projects` page opens in Edit view as an editable draft without creating `projects.md`

### Requirement: Open external links with the system handler
Inline Markdown links with `http`, `https`, or `mailto` destinations MUST open through the system default handler while the current note stays open in the application.

#### Scenario: Web and email links
- **WHEN** the user activates an `https://example.com` or `mailto:user@example.com` Markdown link in Read view
- **THEN** the system default application handles the destination and the open note stays unchanged

#### Scenario: External handler failure
- **WHEN** the system handler cannot launch the external destination
- **THEN** a brief toast error is shown and the open note stays unchanged

### Requirement: Only Markdown links are interactive
CamelCase words, bare URLs outside Markdown link syntax, and other plain text MUST remain non-interactive in Read view.

#### Scenario: Plain text stays plain
- **WHEN** Read view shows `SomePageName` or a bare `https://example.com` text and also a valid Markdown link
- **THEN** only the Markdown link is activatable while the plain text is not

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
