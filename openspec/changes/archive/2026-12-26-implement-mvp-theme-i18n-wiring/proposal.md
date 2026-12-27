# Proposal

## Why

The MVP shell must consume host appearance events through Pinia, apply shared core theme tokens as CSS variables/attributes with Automatic system polarity and named theme polarity, and initialize localization before rendering using direct catalog loading with `CARTAPACIO_LOCALEDIR` resolution and safe English fallback.

## What Changes

- Extend Pinia app store with appearance initialization, `appearance:changed` handling, and immediate theme application; update `applyThemeToDocument` for named-theme polarity, optional runtime system colors, and Read-view background coverage; extend appearance adapter with optional runtime colors.
- Add pure PO/JSON catalog parsing and locale preference helpers to core i18n; add host locale adapter resolving `CARTAPACIO_LOCALEDIR` before development/packaged/installed directories with ordered environment locale candidates and graceful fallback.
- Load bundled source PO catalogs directly in renderer before mount, overlay host compiled JSON catalog via startup locale endpoint, localize key shell/menu/search/tasks/native dialog strings, update POTFILES/checks, and add theme/appearance event + i18n runtime/component tests.

No spec-level behavior changes (implements adapted specs).
