# Proposal

## Why

The app must follow the system appearance and remain readable with high contrast.
The preview already had dark and high-contrast classes, but the chrome's high
contrast state relied only on the GTK theme name and there was no dedicated theme
test coverage.

## What Changes

- Read high contrast from `Adw.StyleManager` and fall back to the GTK theme name.
- Keep the existing Follow System / Light / Dark preference.
- Verify the preview uses semantic CSS variables, underlined links, visible
  focus outlines, images, tables, and scrollable code in all modes.
- Add UI tests for dark rendering, high contrast, and appearance changes.

## Capabilities

### New Capabilities

- `theme`: chrome and preview appearance synchronization, dark mode, high
  contrast, and accessible link/table/code styling.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow.preview_appearance` also consults `Adw.StyleManager`.
- `PreviewView.render` exposes rendering for tests.
- `CartapacioWindow.refresh_preview_appearance` exposes theme refresh.
- New `tests/ui/test_theme.py`.
