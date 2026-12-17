# Design

## Context

See `proposal.md` for motivation. The current implementation keeps two independent axes:

- `src/storage/preferences.rs` persists `Appearance` (`FollowSystem`, `Light`, `Dark`) and `ReadingTheme` (`ColorblindSafe`, `Monokai`, `Dracula`, `GitHubLight`, `GitHubDark`, `IdleClassic`).
- `src/app/style.rs` maps `Appearance` to `AdwStyleManager::set_color_scheme`, reads the active Adwaita foreground/background/accent, and asks `ReadPalette::derive_with_theme` for colors.
- `src/theme/palette.rs` keeps the active page background and ink from Adwaita and lets named themes override only headings, task markers, code-block surfaces, and syntax tokens.
- `src/app/read_view.rs` applies palette colors through `GtkTextTag`s; the surrounding `GtkTextView` and `GtkScrolledWindow` still use Adwaita's view/window background.
- `preview_context()` passes `palette.ink` and `palette.background` to LaTeX math and Mermaid, so those capabilities will inherit a themed page background once the palette owns it.

Constraints: `src/theme/` and `src/storage/` must remain GTK-free, files must stay under 1000 lines, preferences must remain backward compatible, and existing non-color accessibility cues and contrast tests must keep passing.

## Goals / Non-Goals

**Goals:**

- Make one persisted color-theme choice the source of truth for both Read-view colors and application light/dark polarity.
- Keep Automatic driven by runtime Adwaita colors so system/distro accents and system light/dark changes continue to work.
- Give named themes complete, contrast-checked Read-view palettes with distinct page, inline-code, and code-block surfaces.
- Style the full Read-view content area so margins and empty space match the themed page background.
- Migrate version-1 preferences deterministically without losing capability/plugin toggles.
- Keep GTK, palette policy, and persistence separated by their existing domain boundaries.

**Non-Goals:**

- Tinting application chrome, sidebar, header bar, dialogs, or Edit view with named-theme accent or syntax colors.
- Adding user-defined themes or non-classic named themes beyond the selected classic set.
- Changing syntax language coverage, Markdown parsing, or note file formats.
- Changing high-contrast non-color cue policy.
- Preserving an independent forced app style when a named theme or Automatic is selected.

## Decisions

### 1. Model color theme and polarity in the GTK-free theme domain

Rename the core preference type to `ColorTheme` in `src/theme/themes.rs`:

```rust
pub enum ThemePolarity { Light, Dark }
pub enum ColorTheme {
    Automatic,
    Monokai,
    Dracula,
    GitHubLight,
    GitHubDark,
    IdleNew,
    IdleDark,
    SolarizedLight,
    SolarizedDark,
    GruvboxLight,
    GruvboxDark,
    OneLight,
    OneDark,
}
```

- `ColorTheme::polarity() -> Option<ThemePolarity>` returns `None` for `Automatic` and `Some(...)` for fixed themes.
- `ColorTheme::id()` writes `automatic`, `monokai`, `dracula`, `github-light`, `github-dark`, `idle-new`, `idle-dark`, `solarized-light`, `solarized-dark`, `gruvbox-light`, `gruvbox-dark`, `one-light`, and `one-dark`.
- `ColorTheme::from_id()` accepts the legacy `colorblind-safe` identifier as an alias for `Automatic` and the legacy `idle-classic` identifier as an alias for `IdleNew`.
- `COLOR_THEMES` keeps display order with `Automatic` first.

Each named `ThemeSpec` gains `polarity`, `page_background`, `page_ink`, and `code_surface`, while retaining `code_block_surface`, `code_block_ink`, `heading`, task anchors, and syntax anchors. Page, inline-code, and code-block surfaces:

| Theme | Polarity | Page background | Inline-code surface | Code-block surface |
| --- | --- | --- | --- | --- |
| Automatic | system | runtime Adwaita `view_bg_color` | derived subtle surface (current behavior) | same as inline surface |
| Monokai | Dark | `#272822` | `#383933` | `#1e1f1a` |
| Dracula | Dark | `#282a36` | `#393a45` | `#21222c` |
| GitHub Light | Light | `#ffffff` | `#eaeef2` | `#f6f8fa` |
| GitHub Dark | Dark | `#0d1117` | `#1f2630` | `#161b22` |
| IDLE New | Light | `#ffffff` | `#ececec` | `#f7f7f7` |
| IDLE Dark | Dark | `#002240` | `#163e4a` | `#001a33` |
| Solarized Light | Light | `#fdf6e3` | `#fffbea` | `#eee8d5` |
| Solarized Dark | Dark | `#002b36` | `#001d26` | `#073642` |
| Gruvbox Light | Light | `#fbf1c7` | `#fdf5cf` | `#f2e5bc` |
| Gruvbox Dark | Dark | `#282828` | `#383633` | `#1d2021` |
| One Light | Light | `#fafafa` | `#e7e7e7` | `#f0f0f0` |
| One Dark | Dark | `#282c34` | `#32373f` | `#21252b` |

`ReadPalette::derive_with_theme` changes in two branches:

- **Automatic** keeps today's derivation from the passed Adwaita foreground, background, and accent, producing the existing colorblind-safe roles.
- **Named** uses `spec.page_background` as `palette.background`, contrast-checks `spec.page_ink` as `palette.ink`, derives `secondary_ink` and `rule` from that page pair, uses `spec.code_surface` for inline code, uses `spec.code_block_surface` and `spec.code_block_ink` for blocks, uses the contrast-checked theme heading as the link anchor (underline remains the non-color cue), and contrast-checks tasks against the page and syntax against the code-block surface.
- **High contrast** keeps the current early-return flattening path: `palette.background` is the active scheme's background, every decorative role collapses to the active foreground/background, and named page backgrounds are not used.

Rationale: the policy stays pure and testable, theme metadata stays data-driven (open/closed for adding themes), and the GTK adapter remains the only module that knows about `AdwStyleManager`.

### 2. Map theme polarity to Adwaita in the GTK adapter

In `src/app/style.rs`:

- Replace `Appearance`/`color_scheme`/`apply_appearance` with `ColorTheme`-based mapping:
  - `Automatic` -> `adw::ColorScheme::Default`
  - `Some(Light)` -> `adw::ColorScheme::ForceLight`
  - `Some(Dark)` -> `adw::ColorScheme::ForceDark`
- Call the apply function at startup in `build_ui` and when Preferences changes the color theme.
- Update the dark fallback background constant to Adwaita's `#1d1d20` while still preferring `lookup_color("view_bg_color")`.
- `ReadViewStyle::resolve` receives `ColorTheme` and builds `ReadPalette` with the existing contrast policy.

Application chrome, dialogs, sidebar, and Edit view keep libadwaita styling; only their light/dark scheme changes.

### 3. Apply the themed page background to the full Read-view surface

`PreviewContext` already carries `palette.background` and `palette.foreground`, so math and Mermaid need no API change. The GTK Read view needs a surface-level background because text tags only cover runs/paragraphs:

- Add a small separate CSS provider managed by `style.rs` whose rule targets a dedicated class such as `.cartapacio-themed-surface` with `background-color: <palette.background hex>`.
- When a named theme is active in normal contrast, add that class to the Read-view `TextView` and its surrounding Read-view scrolled surface, and load the palette background into the provider. On `Automatic` or high contrast, remove the class so Adwaita's native `view_bg_color`/high-contrast background shows through.
- Keep existing text tags for ink, headings, links, code spans/blocks, tasks, syntax, and rules. `preview_context()` continues consuming the resolved palette, so math and Mermaid backgrounds follow named themes automatically.
- Because named theme polarity also forces the app's Adwaita polarity, selection, caret, scrollbars, and surrounding chrome remain compatible with the themed content.

### 4. Persist version-2 color theme with explicit version-1 migration

In `src/storage/preferences.rs`:

- Remove `Appearance` and the `appearance` field/accessors from `AppPreferences`; store `color_theme: ColorTheme` with `Automatic` default.
- Bump `PREFERENCES_VERSION` to `"2"` and serialize `version=2` and `color-theme=<id>`.
- Parser behavior:
  - Version 1 accepts `appearance` (`system`, `light`, `dark`) and `reading-theme` (`colorblind-safe`, `idle-classic`, or a named theme). Parse all keys independently of line order, then finalize:
    - named `reading-theme` wins and becomes the color theme;
    - missing or `colorblind-safe` reading theme becomes `Automatic`, ignoring the legacy appearance.
  - Version 2 accepts `color-theme` (including the legacy `colorblind-safe` and `idle-classic` aliases) and feature toggles.
  - Missing keys resolve to defaults; unknown versions or malformed appearance/theme values reject the file and fall back to defaults without failing startup.
  - Unknown feature identifiers remain tolerant via `RequestedPreferences` as today.
- Saving always writes version 2; existing capability/plugin tests keep passing.

Rationale: one atomic migration point, explicit conflict policy (named theme wins), and no hidden stale appearance state.

### 5. Simplify Preferences UI and live updates

In `src/app/dialogs/preferences.rs`:

- Remove `build_appearance_group` and `set_appearance`.
- Keep one accessible group (for example, Appearance / Color Theme) with a single `Color Theme` combo listing `COLOR_THEMES`. The subtitle explains that Automatic follows system colors and named themes also set the app light/dark style.
- `set_color_theme` persists, applies the Adwaita color scheme, and re-renders an open Read view. Startup applies the restored theme before presenting the window.
- Presentation-change listeners for system dark/accent/font/contrast/scale remain; with named themes they are harmless, and with Automatic they refresh when the system changes.

### 6. Architecture overview (SOLID, DRY, KISS)

The design keeps one policy derivation, one persistence migration point, and one GTK boundary. Theme specs are open for extension by adding data, while the palette engine and adapter do not branch on individual theme names inside UI code.

```mermaid
classDiagram
    class ColorTheme {
        <<enumeration>>
        Automatic
        Monokai
        Dracula
        GitHubLight
        GitHubDark
        IdleNew
        IdleDark
        SolarizedLight
        SolarizedDark
        GruvboxLight
        GruvboxDark
        OneLight
        OneDark
        +id() &str
        +from_id(&str) Option~ColorTheme~
        +label() &str
        +polarity() Option~ThemePolarity~
    }
    class ThemePolarity {
        <<enumeration>>
        Light
        Dark
    }
    class ThemeSpec {
        +polarity ThemePolarity
        +page_background Rgb
        +page_ink Rgb
        +code_surface Rgb
        +code_block_surface Rgb
        +code_block_ink Rgb
        +heading Rgb
        +task_checked Rgb
        +task_unchecked Rgb
        +syntax SyntaxPalette
    }
    class ReadPalette {
        +background Rgb
        +ink Rgb
        +secondary_ink Rgb
        +heading Rgb
        +link Rgb
        +code_surface Rgb
        +code_block_surface Rgb
        +code_block_ink Rgb
        +rule Rgb
        +task_checked Rgb
        +task_unchecked Rgb
        +syntax SyntaxPalette
        +high_contrast bool
        +derive_with_theme(fg, bg, accent, high_contrast, theme) ReadPalette
    }
    class AppPreferences {
        +color_theme() ColorTheme
        +set_color_theme(ColorTheme)
        +requested() RequestedPreferences
    }
    class GtkStyleAdapter {
        +color_scheme(ColorTheme) ColorScheme
        +apply_color_theme(ColorTheme)
        +resolve(TextView, ColorTheme) ReadViewStyle
        +apply_surface_background(...)
    }
    class PreviewContext {
        +foreground_color String
        +background_color String
    }
    class Capabilities {
        +LaTeX math renderer
        +Mermaid renderer
    }

    ColorTheme --> ThemePolarity : polarity()
    ColorTheme --> ThemeSpec : named_spec()
    ReadPalette ..> ThemeSpec : consumes data
    AppPreferences --> ColorTheme : persists one choice
    GtkStyleAdapter --> ColorTheme : maps polarity
    GtkStyleAdapter --> ReadPalette : derives
    GtkStyleAdapter --> PreviewContext : shares palette
    PreviewContext --> Capabilities : background and foreground
```

Dependency direction is inward: `storage` and `app` depend on `theme`; `theme` has no GTK or persistence dependency. Named themes are data in one `ThemeSpec` table (DRY), while the policy and GTK adapter remain single implementations.

```mermaid
sequenceDiagram
    actor User
    participant Prefs as Preferences dialog
    participant Store as PreferencesStore
    participant Style as style.rs adapter
    participant Adw as AdwStyleManager
    participant Read as Read view
    participant Cap as Math/Mermaid

    User->>Prefs: Select Color Theme (e.g. Monokai)
    Prefs->>Store: save version=2 color-theme=monokai
    Prefs->>Style: set color scheme from polarity
    Style->>Adw: set_color_scheme(ForceDark)
    Adw-->>Read: dark scheme applied to chrome and Edit view
    Prefs->>Read: rerender open Read view
    Read->>Style: resolve(view, Monokai)
    Style->>Style: ReadPalette::derive_with_theme(...)
    alt normal contrast with named theme
        Style->>Read: set themed surface background CSS
    else Automatic or high contrast
        Style->>Read: remove themed surface override
    end
    Read->>Cap: preview_context(theme background/foreground)
    Cap-->>Read: themed math and Mermaid output
```

```mermaid
flowchart TD
    A[Load preferences.conf] --> B{Version}
    B -- 2 --> C[Read color-theme key or default Automatic]
    B -- 1 --> D{reading-theme value}
    D -- named theme --> E[Use named theme; ignore legacy appearance]
    D -- colorblind-safe or missing --> F[Use Automatic; ignore legacy appearance]
    B -- missing/malformed --> G[Fall back to defaults and safe feature states]
    C --> H[Apply Adwaita polarity from ColorTheme]
    E --> H
    F --> H
    G --> H
```

## Risks / Trade-offs

- **Named theme forcing whole-app polarity removes mixed light/dark combinations** -> Accepted by this change; Preferences exposes one coherent choice and documentation explains Automatic versus named themes.
- **Contrast enforcement may shift canonical syntax colors slightly** -> Keep theme anchors canonical and let the existing `ensure_contrast` fallback adjust only low-contrast roles; tests assert every role meets its target on the correct surface.
- **Theme background could seam against Adwaita window/chrome colors** -> Style the Read-view scrolled surface and text view together, and rely on matching app polarity so selection, scrollbars, and surrounding chrome stay coherent.
- **CSS background override could bleed into high-contrast mode** -> Remove the themed surface class whenever `palette.high_contrast` is true and keep the existing flattening tests/manual checks.
- **Legacy forced appearance is lost when migrating Adaptive themes** -> Explicit, documented migration rule: `colorblind-safe`/missing themes become Automatic; named themes keep their polarity, and legacy `idle-classic` becomes `IDLE New`.
- **Existing external tests/doc examples refer to `ReadingTheme`** -> Update crate exports, docs, and tests together; keep the legacy identifiers as parsing aliases to avoid breaking stored data.

## Migration Plan

1. Update the theme domain to `ColorTheme`, polarity metadata, complete named specs including IDLE New/Dark, Solarized Light/Dark, Gruvbox Light/Dark, and One Light/Dark, and palette derivation with unit/doctest coverage.
2. Update preferences to version 2 with version-1 parser/migration tests and the `colorblind-safe` and `idle-classic` aliases.
3. Update the GTK adapter, startup flow, Preferences dialog, Read-view surface styling, and capability context.
4. Update user/developer documentation and spec deltas, run strict checks, and manually verify light/dark named themes, Automatic on system light/dark, high contrast, and a page containing headings, tasks, code, math, and Mermaid.

Rollback is straightforward during development because note files never contain preference or theme data; reverting the preference parser would read only version-1 files, so a downgrade after version-2 saves would require resetting `preferences.conf` to defaults.
