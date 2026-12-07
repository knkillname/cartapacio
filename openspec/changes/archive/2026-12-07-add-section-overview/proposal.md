# Proposal

## Why

Selecting a section currently shows a generic placeholder. The HIG parent-view
pattern needs a section overview that lists its child sections and pages and
gives each row a direct destination.

## What Changes

- Replace the section placeholder with a section overview stack.
- List child sections and pages as `Adw.ActionRow` entries with icons and
  chevrons for sections.
- Open a child page or child section when its row is activated.
- Show `Adw.StatusPage` "Empty Section" for sections with no children.
- Show the section name and breadcrumb in the content header.
- Add a visible "New Page" action placeholder for later wiring.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: add the section overview, child activation, empty section state,
  breadcrumb, and New Page action.

## Impact

- `CartapacioWindow` gains section list and empty state widgets.
- Sidebar selection now routes sections to the overview.
- New UI tests.
- No domain or dependency changes.
