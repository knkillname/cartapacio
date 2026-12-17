# Proposal

## Why

Named Markdown reading themes currently recolor only headings, task markers, code-block surfaces, and syntax tokens while the page background stays tied to the separate Appearance preference. Selecting a dark theme such as Monokai in a light application therefore produces a pale page with dark code blocks instead of the expected themed reading surface.

Unifying application polarity with the color theme makes each theme a coherent visual identity: Automatic follows system Adwaita colors, while named themes define both their light or dark Adwaita polarity and the complete Read-view palette. This also removes the redundant Appearance selector and resolves the conflict between independent app style and reading colors.

## What Changes

- **BREAKING** Replace the separate Appearance preference (`Follow System`, `Light`, `Dark`) and Markdown reading theme with one color-theme preference.
- Add `Automatic` as the default color theme, following the system light or dark Adwaita style and using runtime Adwaita background, foreground, and accent colors with the current colorblind-safe semantic anchors. It replaces the selectable `Colorblind-safe` option.
- Offer one unified selector with `Automatic`, `Monokai`, `Dracula`, `GitHub Light`, `GitHub Dark`, `IDLE New`, `IDLE Dark`, `Solarized Light`, `Solarized Dark`, `Gruvbox Light`, `Gruvbox Dark`, `One Light`, and `One Dark`.
- Classify named color themes by polarity: `GitHub Light`, `IDLE New`, `Solarized Light`, `Gruvbox Light`, and `One Light` are light; `Monokai`, `Dracula`, `GitHub Dark`, `IDLE Dark`, `Solarized Dark`, `Gruvbox Dark`, and `One Dark` are dark.
- Apply a named theme's polarity to the whole application through `AdwStyleManager`; application chrome, dialogs, sidebar, and Edit view keep native Adwaita colors for that polarity.
- Extend named themes to style the complete Read-view page, including page background and ink, while separating page, inline-code, and code-block surfaces and preserving contrast-checked links, rules, headings, tasks, inline code, and syntax tokens.
- Apply the themed Read-view background to the entire rendered view and pass its background and foreground to LaTeX math and Mermaid diagrams, except in high-contrast mode where decorative theme colors and theme backgrounds remain flattened to the active high-contrast scheme.
- Bump the preferences format to version 2 with a `color-theme` key, accept legacy `colorblind-safe` as an alias for `automatic` and `idle-classic` as an alias for `idle-new`, and migrate version-1 files: named themes win over the old appearance, while missing or `colorblind-safe` themes migrate to `automatic`.
- Remove the Appearance preference group from the Preferences dialog and update the remaining color-theme row and documentation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reading-themes`: Replaces separate appearance and reading-theme requirements with a unified polarity-aware color-theme preference, Automatic theme, complete named Read-view palettes, and version-2 preference migration.
- `note-editor`: Updates Read-view semantic theme colors so the selected color theme supplies the page background and full semantic palette, while Automatic follows system Adwaita colors and high contrast still flattens decoration.
- `notebook-interface`: Updates the main-window style requirement so the workspace uses the active Adwaita light or dark scheme determined by Automatic or the selected color theme instead of always following only the system style.

## Impact

- `src/theme/`: color theme enum, polarity metadata, complete named theme specifications, palette derivation, and tests.
- `src/storage/preferences.rs`: version-2 app preferences, legacy migration, validation, and tests.
- `src/app/style.rs`, `src/app/pages.rs`, `src/app/read_view.rs`, `src/app/mod.rs`, and `src/app/connections.rs`: theme resolution, Adwaita scheme application, Read-view background styling, and capability context.
- `src/app/dialogs/preferences.rs`: single color-theme preference row and removal of the Appearance group.
- Mermaid and LaTeX capabilities inherit the themed page background through the shared preview context without changing their public behavior.
- `docs/` user and developer pages covering preferences, reading, themes, math, diagrams, and manual UI verification.
- `openspec/specs/reading-themes`, `note-editor`, and `notebook-interface`.
