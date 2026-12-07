# adaptive-layout Specification

## Purpose

Keep the reader usable from narrow mobile-like widths to large desktops.

## Requirements

### Requirement: Responsive breakpoints

The window SHALL collapse the sidebar and simplify the header below 500 px and
restore the wide layout above it.

#### Scenario: Narrow window

- **WHEN** the window is 360 px wide
- **THEN** the split view is collapsed and the sidebar toggle is visible

#### Scenario: Wide window

- **WHEN** the window is 1024 px wide
- **THEN** the split view is expanded and the narrow primary menu is hidden

### Requirement: Narrow header actions

The content header SHALL keep the primary menu, page menu, search, and edit
controls reachable at narrow widths.

#### Scenario: Inspecting the narrow header

- **WHEN** the sidebar is collapsed
- **THEN** the content primary menu and page actions are visible

### Requirement: Sidebar restoration

The narrow sidebar toggle SHALL reveal the sidebar.

#### Scenario: Restoring the sidebar

- **WHEN** the sidebar toggle is activated
- **THEN** the split view shows the sidebar

### Requirement: Content width

Page content SHALL be constrained to a readable maximum width.

#### Scenario: Wide desktop

- **WHEN** the window is very wide
- **THEN** page content is clamped to 1000 px

### Requirement: Overflow behavior

Code blocks and tables SHALL scroll horizontally rather than overflow the
window.

#### Scenario: Rendering long code

- **WHEN** a page contains long code
- **THEN** the preview CSS allows horizontal scrolling

### Requirement: Resize stability

Changing window sizes SHALL leave the split view and content intact.

#### Scenario: Resizing

- **WHEN** the window is resized through several sizes
- **THEN** no error occurs and the split view remains
