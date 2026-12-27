# Design

## Context

Shipped PO catalogs already contained complete historical messages; core i18n provides gettext runtime/plural/format/mnemonic helpers and renderer runtime loads bundled source PO catalogs directly with host compiled JSON override. OS-39 closes remaining new UI strings, formatting, and verification docs.

## Decisions

- Core `format.ts` adds `intlLocaleTag`, `formatLocaleDateTime`, `formatCalendarMonth`, `weekdayLabelsMonday`, and `formatLocaleFileSize` using `Intl.DateTimeFormat`/`Intl.NumberFormat` with unit styles and safe fallbacks; MonthCalendar uses month/weekday helpers (UTC stable Monday-start), ResourceView shows localized size, and trash/properties/recovery timestamps format through active `i18nState.locale`. Technical storage timestamps/paths unchanged.
- New complete UI messages are appended to `po/cartapacio.pot` and all five shipped PO catalogs (`es`, `fr`, `de`, `pt_BR`, `it`) with matching placeholders and headers; existing messages reused where equivalent (`Grid View`, `List View`, `Couldn’t open page`, etc.). Vue components/App/stores call reactive `t`/`tf` for visible/accessible strings; POTFILES lists all renderer Vue/TS sources containing gettext calls so `scripts/i18n.mjs check` validates template freshness/completeness/formats.
- Tests cover new formatting helpers with locale-specific decimal/month/weekday outputs, POTFILES includes renderer/main sources, Spanish component/accessible-label/calendar/file-size rendering, compile/check catalogs, and fallback; docs verification record added to locale-verification page with updated timestamp; platform-spikes updated.

## Diagram

```mermaid
classDiagram
    class I18nRuntime {
      +t()
      +tf()
      +formatCalendarMonth()
      +formatLocaleFileSize()
    }
    class RendererLocale {
      +initializeRendererI18n()
      +setLocaleCatalog()
    }
    class VueComponents
    class PoCatalogs
    RendererLocale --> PoCatalogs : bundled PO / host JSON
    VueComponents --> I18nRuntime : reactive t/tf
    VueComponents --> RendererLocale : active locale
```

Formatting and translations remain pure shared data; components consume reactive helpers directly with no per-render IPC (SRP/DRY/KISS).

## Risks

- Appending PO entries must preserve syntax/format checks: validated with `msgfmt --check --check-format` via `scripts/i18n.sh check`.
- Dynamic accessible labels must remain complete messages: templates use positional placeholders registered in POT and translated per locale.
