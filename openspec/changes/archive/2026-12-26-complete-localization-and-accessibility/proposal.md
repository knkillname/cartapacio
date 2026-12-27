# Proposal

## Why

The application must present complete translated messages and locale-aware formatting in all shipped locales, expose translated accessible names/tooltips/toasts, keep keyboard/high-contrast/large-text/reduced-motion accessibility, and document locale verification evidence.

## What Changes

- Add core `Intl`-backed locale formatting helpers for BCP-47 tags, date/time display, calendar month/weekday labels, and locale-aware file sizes; use them in calendar, trash/properties/recovery timestamps, and Resource Explorer sizes.
- Localize remaining Vue/App/sidebar/context-menu/dialog/markdown/task/resource strings with existing catalog messages and add complete translations in `es`/`fr`/`de`/`pt_BR`/`it` for new complete messages, including accessible labels/tooltips/toasts; inventory renderer Vue/TS translatable sources in POTFILES and validate catalogs/template via i18n check.
- Expand i18n runtime/tooling/component tests for format helpers, POTFILES coverage, Spanish UI/calendar/file-size/accessible label rendering, plural/placeholder/mnemonic checks, and fallback; document TypeScript/Vue locale verification record in locale-verification docs and update platform spikes.

No spec-level behavior changes (completes localization/accessibility requirements).
