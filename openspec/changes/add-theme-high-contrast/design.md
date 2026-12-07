# Design

## Context

See `proposal.md`. `Adw.StyleManager` drives Follow System/Light/Dark, and the
preview renderer already emits `dark` and `high-contrast` body classes with CSS
variables for background, foreground, muted text, borders, accent, code, and
quotes.

## Decisions

### 1. High contrast from the style manager first

`preview_appearance` reads `Adw.StyleManager.get_high_contrast()` and also keeps
the GTK theme-name fallback. Dark mode continues to come from the style manager.

### 2. Semantic CSS variables

The preview uses `--bg`, `--fg`, `--muted`, `--border`, `--accent`, `--code-bg`,
and `--quote-bg`. Mode classes override the variables rather than scattering
colours through rules.

### 3. Non-colour link cues

Links keep underlines and a visible focus outline, so they remain
distinguishable without colour.

### 4. Images, tables, and code

Images scale to the content width, tables use borders and header backgrounds,
and code blocks scroll horizontally instead of overflowing.

### 5. Testability

`PreviewView.render` and `CartapacioWindow.refresh_preview_appearance` provide
public entry points for theme tests.

## Risks / Trade-offs

- **WebKit cannot consume Adwaita GTK CSS variables directly** → The preview
  mirrors the palette through its own semantic variables.
- **High contrast cannot be forced through StyleManager in tests** → The renderer
  is tested with `high_contrast=True`, and the window path is tested through the
  available style state.
