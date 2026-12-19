# Proposal

## Why

Cartapacio now has gettext-based UI localization and a complete Spanish catalog, but the translation workflow is not yet ready for a 1.0 release that ships English, Spanish, French, German, Brazilian Portuguese, and Italian: the template can drift from the source strings, catalog headers and completeness are not consistently enforced, there is no multilingual product terminology glossary or repeatable locale verification checklist, and `install.sh` still prints English-only messages outside the gettext catalog. Before shipping 1.0, the project needs complete verified catalogs for every supported language, a predictable string-freeze and translation-update workflow, consistent product terminology, and a localized installer that still works when translation support is unavailable.

## What Changes

- Strengthen `scripts/i18n.sh` so extraction covers the installer and validation detects stale templates, missing or inconsistent `po/LINGUAS` entries, invalid or missing gettext headers (`Language`, UTF-8 `Content-Type`, and `Plural-Forms`), and incomplete or fuzzy shipped catalogs. Treat `po/LINGUAS` as the authoritative shipped-locale list for compilation and release packaging while allowing work-in-progress catalogs to remain valid text sources.
- Ship complete gettext catalogs for Spanish (`es`), French (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`), listed in `po/LINGUAS`; English remains the source language and fallback without a compiled catalog. Each catalog includes correct locale headers, plural rules, application strings, and desktop metadata.
- Add a product translation glossary under `docs/development/` covering core concepts such as notebook, page, Read view, Edit view, resource, capability, plugin, task, journal, properties, and related UI terms, with canonical English source terms, translations for all five supported non-English locales, definitions, and do-not-translate guidance.
- Document the pre-1.0 string-freeze process, `msgmerge` catalog update workflow, and repository conventions for collaborative platforms such as Weblate without committing platform-specific credentials or configuration.
- Add a per-locale verification checklist and automated coverage for plural forms including multi-category fixtures and each shipped locale's rules, dates/times and file sizes, mnemonic allocation and key conflicts, accessible names, tooltips and toasts, localized desktop `Name`/`Comment`/`Keywords` metadata with `Exec`, and English fallback for missing, fuzzy, or unavailable translations.
- Bring `install.sh` into the gettext catalog: extract and translate its user-facing messages for all five supported locales, publish compiled `cartapacio-locale-<locale>.mo` release assets alongside the archives, and have the installer load the matching catalog when the system `gettext` command and release asset are available. Any missing tool, catalog, or locale falls back silently to English and never blocks installation, update, repair, or failure handling.
- Update release packaging and documentation for the localized installer, catalog assets, multilingual glossary, string freeze, and locale verification workflow, and extend integration tests for all shipped locales and installer localization.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `internationalization`: defines the 1.0 language set (`en` source plus complete `es`, `fr`, `de`, `pt_BR`, and `it` catalogs), enforceable template freshness and shipped-catalog validation, the documented multilingual glossary/string-freeze/msgmerge/Weblate workflow, and repeatable locale readiness verification for plurals, formatting, mnemonics, accessibility text, toasts, desktop metadata, and English fallback.
- `release-installer`: makes installer user-facing output translatable for every shipped locale through release locale catalog assets with silent English fallback, and extends release publishing to ship those catalog assets alongside archives and checksums.

## Impact

- Tooling and sources: `scripts/i18n.sh`, `POTFILES`, `po/cartapacio.pot`, `po/<locale>/LC_MESSAGES/cartapacio.po` for `es`, `fr`, `de`, `pt_BR`, and `it`, and `po/LINGUAS`; `install.sh` user-facing strings become `gettext` messages.
- Packaging and release: `.github/workflows/release.yml` validates catalogs, compiles shipped locales, and publishes `cartapacio-locale-es.mo`, `cartapacio-locale-fr.mo`, `cartapacio-locale-de.mo`, `cartapacio-locale-pt_BR.mo`, and `cartapacio-locale-it.mo` alongside the existing tarballs and checksums; `install.sh` optionally uses the system `gettext` command with no new required runtime dependency for Cartapacio.
- Tests: `tests/i18n_tooling.rs`, `tests/i18n_catalog.rs`, `tests/release_installer.rs`, and documentation validation for new or updated `docs/` pages.
- Documentation: `docs/development/internationalization.md`, a new translation glossary page, a new locale verification checklist page, `docs/development.md`, `docs/installation.md`, and `CHANGELOG.md`.
- Constraints: translation sources stay text-only and compiled `.mo` catalogs are generated only in ignored output or release staging; all repository content remains English; existing installer behavior and error handling remain intact when localization is unavailable.
