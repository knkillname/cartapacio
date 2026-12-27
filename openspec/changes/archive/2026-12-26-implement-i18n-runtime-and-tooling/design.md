# Design

## Context

GNU gettext `.po` files remain the source of truth and translator workflow; compiled `.mo` catalogs and generated desktop files are never committed. Renderer/main import compiled JSON catalogs directly (no IPC); English source strings are the fallback.

## Decisions

- Core runtime is pure and framework-free: `createI18n(headers, entries)` exposes `t`, `tn`, `tf`, `tnf`. Plural expression evaluation uses a small safe recursive-descent parser (no `eval`/`Function`).
- Positional placeholders `%s`, `%d`, `%1$s`, `%2$d`, `%%` are substituted safely; malformed/unmatched placeholders remain literal.
- Mnemonic helpers strip single `_` markers before Unicode letters for accessible names and allocate unique access keys per surface from translated labels; labels without usable letters remain usable without mnemonics.
- Node tooling parses PO files itself for header/completeness/fuzzy checks and invokes `msgfmt` for syntax/format compilation and `msgfmt --desktop` for desktop localization. It scans POTFILES for `t()`, `tn()`, `tf()`, `tnf()`, and shell `translate`/`translate_format` strings.
- `CARTAPACIO_LOCALEDIR` overrides catalog directory in host adapters; core runtime accepts loaded catalogs.

## Diagram

```mermaid
classDiagram
    class I18nRuntime {
      +t(msgid, vars)
      +tn(singular, plural, n, vars)
      +tf(template, args)
      +tnf(singular, plural, n, args)
    }
    class PluralEvaluator {
      +parse(expression)
      +evaluate(n)
    }
    class Mnemonics {
      +stripMarkers(label)
      +allocate(labels)
    }
    class CatalogTooling {
      +check()
      +extract()
      +compile()
      +desktop()
    }
    I18nRuntime --> PluralEvaluator
    CatalogTooling --> I18nRuntime : validates shape
```

One shared runtime handles renderer and host strings; one tool owns all catalog operations so translators keep a single source-only workflow (DRY/SRP/KISS).

## Risks

- Existing catalogs contain legacy Rust msgids; tooling validates their internal completeness and template contains discovered strings, with final translation completion tracked in OS-39.
- Plural expression parser supports the C-like expressions used by gettext catalogs; unsupported expressions fall back safely to singular/plural index 0.
