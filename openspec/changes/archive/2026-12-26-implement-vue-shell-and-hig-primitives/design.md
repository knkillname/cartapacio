# Design

## Context

GNOME HIG parity is achieved through Adwaita-inspired CSS tokens and semantic Vue components, not GTK. Core theme and i18n modules are imported directly by the renderer; main only supplies system appearance events and minimal native strings.

## Decisions

- `styles.css` defines neutral light/dark chrome variables, typography families/sizes from core tokens, spacing/radii/focus outlines, responsive breakpoints at 720 px (sidebar collapse) and 900 px (Contents overlay), and `forced-colors`/high-contrast structural overrides. No color-only state cues.
- `AppShell` owns semantic regions (`header`, `sidebar`, `main`) and slots for contextual header controls, sidebar, banners/search bar, content and panels; visibility logic lives in stores/shell later.
- `ModalDialog` uses Teleport inside app root, role=dialog/aria-modal, labelled title, focus trap cycling Tab/Shift+Tab, initial focus on first focusable or `[data-autofocus]`, Esc emits close, restores previous focus on unmount, and leaves button ordering to consumers (Cancel first).
- `ToastHost` renders polite/assertive live region with optional action button; Banner is persistent region with role=alert/status and Retry/actions slot.
- `useShortcuts` maps accelerator combos independent of DOM; `AccessKeyLabel` composable strips mnemonic markers and allocates per-surface keys with core allocator.
- `applyThemeToDocument` combines core palette/typography CSS vars + `data-polarity`/`data-high-contrast` attributes; no per-label IPC.
- App store (Pinia) exposes toasts, modal stack, appearance/system capabilities, loading spinner state; UI surfaces add feature stores in later changes.

## Diagram

```mermaid
classDiagram
    class AppShell {
      +headerSlot
      +sidebarSlot
      +contentSlot
    }
    class ModalDialog {
      +open
      +title
      +close
      +focusTrap()
    }
    class ToastHost
    class Banner
    class ThemeAdapter {
      +applyThemeToDocument()
    }
    class I18nRuntime
    class AppStore {
      +toasts
      +modals
      +appearance
      +spinner
    }
    AppShell --> AppStore
    ModalDialog --> AppStore
    ToastHost --> AppStore
    ThemeAdapter --> AppStore
```

Primitives depend on one app store and shared core helpers, keeping accessibility behavior consistent across dialogs/surfaces (DRY/SRP/KISS).

## Risks

- Focus trap edge cases with dynamic content: MutationObserver recomputes focusables on keydown each time; tests cover Tab/Shift+Tab/Esc/restore.
- Large-text/high-contrast rendering relies on relative units and system media queries; manual GNOME verification recorded later.
