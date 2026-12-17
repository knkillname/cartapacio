# Spec Delta

## ADDED Requirements

### Requirement: Persisted contents panel visibility
The user's Contents side panel visibility MUST persist across application restarts in the app-wide state file as `toc_open`, defaulting to visible when the key is absent or the file falls back to defaults. Only explicit user toggles of the header `Table of Contents` control or the F9 shortcut MUST update the persisted value.

#### Scenario: Defaults to visible without saved state
- **WHEN** no state file exists or it has no `toc_open` key and an open page has headings with the `toc` capability enabled
- **THEN** Read view shows the Contents side panel with the header toggle checked

#### Scenario: Collapsed panel survives restart
- **WHEN** the user hides the Contents side panel with the header toggle, closes the application, and reopens a page with headings while the capability remains enabled
- **THEN** Read view keeps the Contents side panel hidden with the header toggle unchecked

#### Scenario: Expanded panel survives restart
- **WHEN** the user shows a previously hidden Contents side panel, closes the application, and reopens a page with headings
- **THEN** Read view shows the Contents side panel expanded with the header toggle checked

#### Scenario: Toggle persists immediately
- **WHEN** the user toggles the header `Table of Contents` control while a notebook is open
- **THEN** the `toc_open` value in the app-wide state file matches the new visibility without waiting for application exit

#### Scenario: Panel visibility is app-wide
- **WHEN** the user hides the Contents side panel in one notebook and opens another notebook with headings
- **THEN** the Contents side panel remains hidden with the header toggle unchecked

#### Scenario: Transient hiding does not overwrite preference
- **WHEN** the Contents side panel is hidden only because the user enters Edit view, opens a page without headings, opens the Tasks view, or disables the `toc` capability, and the condition later clears
- **THEN** the Contents side panel restores the visibility previously chosen with the header toggle

#### Scenario: Toggling panel visibility leaves capability preference unchanged
- **WHEN** the user hides or shows the Contents side panel with the header toggle
- **THEN** the `toc` capability remains enabled in app preferences and notebook overrides

### Requirement: Contents panel keyboard shortcut
The Contents utility pane MUST toggle on the standard GNOME `F9` shortcut whenever the header `Table of Contents` control is available, updating the same visibility and persisted state as that control. When unavailable, `F9` MUST have no effect. The header toggle tooltip MUST include the shortcut.

#### Scenario: F9 hides the panel
- **WHEN** the Contents side panel is open in Read view with headings and the user presses `F9`
- **THEN** the panel hides, the header toggle becomes unchecked, and `toc_open` is saved as hidden

#### Scenario: F9 shows the panel
- **WHEN** the Contents side panel is hidden in Read view with headings and the user presses `F9`
- **THEN** the panel appears, the header toggle becomes checked, and `toc_open` is saved as visible

#### Scenario: F9 is inactive when the toggle is unavailable
- **WHEN** the user presses `F9` in Edit view, on a page without headings, in the Tasks view, or while the `toc` capability is disabled
- **THEN** no Contents panel appears and the stored `toc_open` value remains unchanged

#### Scenario: Tooltip advertises the shortcut
- **WHEN** the header `Table of Contents` control is inspected
- **THEN** its tooltip includes `F9` while its accessible name remains `Table of Contents`

### Requirement: Adaptive Contents overlay breakpoint
The Contents utility pane MUST switch to an overlay at or below `900sp` while the left navigation sidebar remains visible at those widths, so Contents overlays the Read content instead of squeezing it at medium window sizes. The left sidebar MUST keep its own compact collapse at or below `720sp`.

#### Scenario: Medium width overlays Contents
- **WHEN** the window width is at or below `900sp` but above `720sp`, the left sidebar is visible, and the Contents panel is open
- **THEN** the Contents panel overlays the Read content while the left sidebar remains visible and the header toggle stays checked

#### Scenario: Compact width collapses both panes
- **WHEN** the window width is at or below `720sp`
- **THEN** the left sidebar collapses and the Contents panel behaves as a compact overlay when shown

#### Scenario: Hidden preference stays hidden across widths
- **WHEN** `toc_open` is false and the window width crosses the Contents overlay threshold
- **THEN** the Contents panel stays hidden and no toggle pressed state changes
