# Design

## Context

See `proposal.md`. The shell is an `Adw.NavigationSplitView` with a sidebar and
content page. GTK handles list keyboard navigation; libadwaita handles the split
view collapse.

## Decisions

### 1. Narrow breakpoint

`max-width: 500px` sets the split view collapsed, reveals the content-header
primary menu, reveals the sidebar toggle, and hides the back/forward buttons.
History remains available through Alt+Left/Right.

### 2. Wide breakpoint

`min-width: 501px` restores the split view, hides the narrow primary menu and
sidebar toggle, and reveals the history buttons.

### 3. Sidebar toggle

The toggle calls `NavigationSplitView.set_show_content(False)`, which displays
the sidebar at narrow widths.

### 4. Content clamp

The page stack is wrapped in `Adw.Clamp` with a 1000 px maximum and an 800 px
tightening threshold. Preview CSS already constrains text to 78ch and allows
horizontal scrolling for code and tables.

### 5. Test strategy

Tests verify the clamp, the narrow collapse and header controls, sidebar
restoration, action reachability, preview scrolling hooks, and resize stability.

## Risks / Trade-offs

- **No window manager in headless tests** → The wide state is checked before
  requesting a narrow size; tests do not depend on resizing back.
- **Back/forward hidden at narrow widths** → Alt+arrows remain and the menu
  actions are unchanged.
