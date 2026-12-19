# Design

## Context

See `proposal.md` for motivation and `specs/` for required behavior. The application already uses GNU gettext through `src/i18n/`, stores only `.pot`/`.po` sources in `po/`, validates catalogs with `scripts/i18n.sh check`, and compiles catalogs during development and release packaging. Spanish (`es`) is currently the only shipped translated locale and is complete; this change expands the 1.0 language set to English as source and fallback plus complete catalogs for Spanish (`es`), French (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`). The installer is a standalone Bash script fetched from a raw URL; it can run without the application installed and may encounter missing runtime libraries, failed downloads, corrupted checksums, or unavailable release assets.

The repository rules still apply: no compiled `.mo` or generated desktop files in version control, English repository content, strict Rust checks, and Cartapacio documentation pages under `docs/` with valid front matter and relative links.

## Goals / Non-Goals

**Goals:**
- Ship complete, validated translation catalogs for `es`, `fr`, `de`, `pt_BR`, and `it`, with English as the source language and fallback, and list the five translated locales in `po/LINGUAS`.
- Make template freshness, catalog headers, shipped-locale completeness, and source-only rules enforceable in one validation path used by developers and releases.
- Define `po/LINGUAS` as the authoritative shipped-locale set while allowing incomplete work-in-progress catalogs outside release packaging.
- Document multilingual terminology, pre-1.0 string freeze, collaborative translation (`msgmerge`/Weblate), and manual target-locale verification consistently with the existing contributor guides.
- Extend automated verification so every shipped locale is tested generically, including representative translated strings and locale-specific plural rules.
- Localize `install.sh` from the same gettext sources for all five translated locales, with release-provided compiled catalog assets and completely silent English fallback.

**Non-Goals:**
- No locales beyond the 1.0 set (English source plus `es`, `fr`, `de`, `pt_BR`, and `it`); no separate `en` gettext catalog is added because English source strings are the runtime fallback.
- No runtime Weblate configuration, credentials, webhooks, or hosted-service integration is committed.
- No in-app language switcher, no RTL layout work, and no change to note serialization or user data formats.
- No new required runtime dependency for the application; `gettext` remains optional for the installer.

## Decisions

### 1. One validation pipeline with explicit shipped-locale boundary

Extend `scripts/i18n.sh` so each subcommand has one responsibility but shares the same `po/LINGUAS` reader and catalog helpers:

- `extract` extracts from all `POTFILES` entries grouped by source type: Rust (`xgettext --language=Rust`), desktop template (`xgettext --language=Desktop`), and shell installer (`xgettext --language=Shell` with documented keywords/flags) merged into `po/cartapacio.pot`.
- `check` validates, in order: `POTFILES` entries exist and include `install.sh` and the desktop template; a fresh extraction normalized without timestamps/source locations matches the committed template; all `.po` files are syntactically valid and have matching `Language`, UTF-8 `Content-Type`, and `Plural-Forms` headers; `po/LINGUAS` entries each have a catalog and are complete with no untranslated or fuzzy messages; no generated `.mo` or `.desktop` files are tracked.
- `compile` and `desktop` operate only on locales listed in `po/LINGUAS`. A valid partial catalog not listed in `po/LINGUAS` remains a legal work-in-progress source but is excluded from compiled output, generated desktop entries, archives, and release locale assets. `check` still validates its syntax and required headers.
- For the 1.0 tree, `po/LINGUAS` lists `es`, `fr`, `de`, `pt_BR`, and `it`. Each catalog carries the matching `Language` header, UTF-8 `Content-Type`, and locale-appropriate `Plural-Forms`: French uses its `(n > 1)` rule, while Spanish, German, Brazilian Portuguese, and Italian use their singular/plural rules; `pt_BR` is a regional locale with underscore-separated directory and asset names.

Template freshness compares normalized message inventories (using gettext normalization that omits header creation dates and source line locations) so line-number shifts do not force needless template churn while added, removed, or changed source messages fail the check. Completeness uses gettext's untranslated/fuzzy inspection against the template for shipped locales only.

Alternative considered: requiring all `.po` files under `po/` to be complete. Rejected because collaborative platforms and contributors need to commit partial work-in-progress translations without blocking releases. Alternative considered: checking only `msgfmt --check` as today. Rejected because it accepts stale templates, missing `Plural-Forms`, and incomplete shipped catalogs.

### 2. Documentation as part of the translation contract

Add two Cartapacio notebook pages under `docs/development/` and update the existing i18n and contributor navigation pages:

- `translation-glossary.md` defines canonical source terms, definitions, do-not-translate guidance, and renderings for Spanish, French, German, Brazilian Portuguese, and Italian for product concepts (`Notebook`, `Page`, `Read view`, `Edit view`, `Resource`, `Capability`, `Plugin`, `Task`, `Journal`, `Properties`, `Table of Contents`, `Page Information`, `Title`, `Tags`, `Created`, `Updated`, `Notebook Settings`, `Color Theme`, `Automatic`, and related terms such as `Resource Explorer`, `Journal Folder`, `Page Template`, and `ignored folder`). It also states conventions for capitalization, typographic punctuation, placeholders, plurals, and mnemonic markers.
- `locale-verification.md` provides the manual per-locale checklist mirroring the automated checks for every shipped locale: plural forms with `msgfmt --check-format` and target-language counts, dates/times/month/weekday names, file sizes, mnemonic/access-key conflicts on each surface, accessible names, tooltips, toasts, desktop `Name`/`Comment`/`Keywords` plus `Exec`, and English fallback for missing/fuzzy messages or missing catalogs. It gives concrete commands using `LANGUAGE`/`LANG` and `CARTAPACIO_LOCALEDIR` for `es`, `fr`, `de`, `pt_BR`, and `it`, and notes target locales must be installed on the host for locale-aware date and size verification.
- `internationalization.md` gains the pre-1.0 string-freeze procedure (finish planned UI strings, `extract`, `msgmerge`, `check`, announce freeze, handle post-freeze exceptions), the `msgmerge --update` workflow for local contributors, the Weblate-ready source-only workflow, and the supported-language list. No platform configuration is committed.

`docs/development.md` links the new pages and `docs/installation.md` documents localized installer behavior, the supported languages, and fallback. All pages use the existing Cartapacio front matter and relative-link conventions.

Alternative considered: putting the glossary and checklist inside the main internationalization page. Rejected because the page would become a mixed reference, workflow, and verification document; separate notebook pages are easier to link and validate.

### 3. Generic automated locale verification

Refactor and extend integration tests so every locale listed in `po/LINGUAS` is checked, not only Spanish:

- `tests/i18n_tooling.rs` covers the strengthened `scripts/i18n.sh` contract in sandbox repositories: stale template rejection, missing/invalid headers and `Plural-Forms`, mismatched locale directory/header, incomplete listed catalog rejection, accepted partial unlisted catalog excluded from compilation, shell installer extraction, and source-only rules.
- `tests/i18n_catalog.rs` iterates shipped locales to assert complete catalogs, successful compilation, and generated desktop entries containing localized `Name`, `Comment`, and `Keywords` with English defaults and `Exec=cartapacio`. Per-locale child-process assertions for `es`, `fr`, `de`, `pt_BR`, and `it` cover translated labels, accessible names, tooltips, and toasts, including singular and plural counts. Additional temporary-catalog child tests cover a synthetic multi-category plural rule (`nplurals=3`), fuzzy/untranslated English fallback, and missing-catalog fallback.
- `src/app/mnemonics.rs` unit tests add representative translated-label cases for Unicode allocation, explicit translator markers, unique allocation per surface, and accessible labels free of `_`.
- Manual target-locale UI checks remain documented because date/time/month/weekday names and locale-specific file-size formatting depend on locale data installed on the host; automated tests verify the helpers and catalog loading without depending on non-English system locales being installed in CI.

Alternative considered: hardcoding translated assertions only for Spanish. Rejected because the 1.0 release ships five translated locales and regressions in any shipped catalog must fail validation; generic catalog/desktop checks plus representative per-locale assertions scale, while isolated fixtures cover plural categories not present in the shipped set.

### 4. Installer localization through release catalog assets

`install.sh` shares the application gettext domain and source catalogs instead of introducing a second translation format:

1. Add `install.sh` to `POTFILES`; wrap every user-facing help, diagnostic, progress, update, and success message in the shell gettext helper/extraction conventions. Complete translations for `es`, `fr`, `de`, `pt_BR`, and `it` are maintained in the five shipped catalogs so completeness includes installer messages.
2. The release workflow compiles shipped catalogs into staging as today and publishes one small asset per shipped locale, `cartapacio-locale-<locale>.mo`, alongside the two archives and their checksums: `cartapacio-locale-es.mo`, `cartapacio-locale-fr.mo`, `cartapacio-locale-de.mo`, `cartapacio-locale-pt_BR.mo`, and `cartapacio-locale-it.mo`. Assets are uploaded from release staging only; no `.mo` file enters the repository.
3. At startup, after determining the release base URL (latest, `--version`, or `CARTAPACIO_DOWNLOAD_BASE`) and before emitting user-facing output where practical, `install.sh` checks for the system `gettext` command. When available, it resolves candidate locale names from the standard gettext environment precedence (`LANGUAGE`, `LC_ALL`, `LC_MESSAGES`, `LANG`), strips encoding/modifier components, normalizes hyphenated identifiers to gettext's underscore form where needed (for example `pt-BR` to `pt_BR`), tries exact and base-language candidates, and downloads the matching `cartapacio-locale-<locale>.mo` asset with the same download tool used for release archives. A downloaded catalog is placed in a temporary `TEXTDOMAINDIR/<locale>/LC_MESSAGES/` tree and used through `TEXTDOMAIN=cartapacio`.
4. Every localization step is best-effort: missing `gettext`, unsupported locale, English locale, download failure, invalid catalog, or missing base URL leaves localization disabled and continues in English without extra user-visible noise. Download base/tool errors still follow the existing installer diagnostics. Localization never changes archive checksum verification, atomic replacement, or rollback behavior.
5. Option parsing and preflight diagnostics are emitted after localization bootstrap so help, option errors, dependency diagnostics, progress, update, and result messages are translated whenever `gettext` and a matching release catalog are available. Only an error that prevents bootstrap itself, such as an unavailable download tool, can fall back to English. Complete messages use shell-compatible positional placeholders validated by catalog format checks; no concatenated translated fragments are introduced.

Alternative considered: embedding generated shell translation tables in `install.sh`. Rejected because it duplicates `.po` translations into generated source, complicates escaping/plurals, and creates sync churn. Alternative considered: reading catalogs from the downloaded release archive. Rejected because help text and early errors occur before the archive exists and a missing archive should be able to produce a localized error. Alternative considered: requiring `gettext-base`/`gettext` at install time. Rejected to keep installation working on minimal systems; English fallback is sufficient when the command is absent.

### 5. Release workflow and installer contract

The release workflow continues to validate the tag, build both architectures, run `scripts/i18n.sh check`, generate the desktop entry, and compile shipped catalogs. It additionally copies each compiled `share/locale/<locale>/LC_MESSAGES/cartapacio.mo` from staging to `dist/cartapacio-locale-<locale>.mo`, uploads locale assets with each architecture artifact, and publishes the four archive/checksum assets plus one locale asset per `po/LINGUAS` entry (for the 1.0 locale set, nine assets total). `install.sh` tests use the existing local `CARTAPACIO_DOWNLOAD_BASE` sandbox to serve fixture archives and catalog assets, test translated output for shipped locales and regional `pt_BR` resolution with compiled fixture catalogs, and verify English fallback when the asset is missing, the locale is unsupported or English, or `gettext` is unavailable, while preserving existing failure-preservation assertions.

### Architecture and interactions

```mermaid
classDiagram
    class CatalogWorkflow {
        <<scripts/i18n.sh>>
        +extract()
        +check()
        +compile()
        +desktop()
    }
    class SourceInventory {
        <<POTFILES>>
        +rust_sources()
        +desktop_template()
        +shell_installer()
    }
    class ShippedLocales {
        <<po/LINGUAS>>
        +listed_locales()
    }
    class SupportedLanguages {
        <<1.0 locale set>>
        +english_source_and_fallback()
        +translated_catalogs()
    }
    class CatalogValidator {
        +template_is_fresh()
        +headers_are_valid()
        +shipped_catalogs_complete()
        +no_compiled_sources_tracked()
    }
    class ReleasePackaging {
        +compile_shipped_catalogs()
        +publish_locale_mo_assets()
    }
    class InstallerLocalizer {
        <<install.sh>>
        +bootstrap_from_release_asset()
        +translate(message)
        +fallback_to_english()
    }
    class Documentation {
        <<docs/development>>
        +glossary()
        +string_freeze_and_msgmerge()
        +locale_checklist()
    }

    CatalogWorkflow --> SourceInventory : reads one inventory
    CatalogWorkflow --> CatalogValidator : delegates validation
    CatalogValidator --> ShippedLocales : scopes completeness and packaging
    ShippedLocales --> SupportedLanguages : lists es, fr, de, pt_BR, it
    ReleasePackaging --> CatalogWorkflow : reuses compile and checks
    ReleasePackaging --> InstallerLocalizer : publishes compiled assets
    Documentation ..> CatalogWorkflow : documents workflow and checks
```

The split keeps one responsibility per teammate (SOLID): extraction, validation, shipped-locale policy, release packaging, and installer localization are separate; all commands reuse the same `POTFILES` and `po/LINGUAS` readers (DRY); and the implementation stays in Bash plus standard gettext tools with no new service or format (KISS).

```mermaid
sequenceDiagram
    participant Dev as Contributor / CI
    participant I18n as scripts/i18n.sh
    participant Gettext as gettext tools
    participant Rel as Release workflow
    participant GH as GitHub Release assets
    participant Inst as install.sh
    participant UI as Installer output

    Dev->>I18n: extract
    I18n->>Gettext: xgettext Rust / Desktop / Shell + merge
    Gettext-->>I18n: po/cartapacio.pot
    Dev->>I18n: check
    I18n->>Gettext: normalize template, validate headers, inspect completeness
    I18n-->>Dev: pass / actionable failure
    Rel->>I18n: check and compile shipped locales
    Rel->>GH: publish archives, checksums, cartapacio-locale-*.mo
    Inst->>GH: fetch matching cartapacio-locale-<locale>.mo (best effort)
    alt catalog and gettext available
        Inst->>UI: translated help, progress, errors, results
    else unavailable / unsupported locale / English
        Inst->>UI: English source messages, unchanged behavior
    end
```

```mermaid
flowchart LR
    A["POTFILES: Rust + desktop + install.sh"] --> B["extract: merged message template"]
    B --> C["check: freshness, headers, source-only"]
    C --> D["po/LINGUAS: es, fr, de, pt_BR, it"]
    D -->|complete catalogs| E["compile: .mo in target/ or release staging"]
    D -->|unlisted WIP| F["syntax/header validation only, never shipped"]
    E --> G["release archives share/locale"]
    E --> H["cartapacio-locale-<locale>.mo assets"]
    H --> I["install.sh optional gettext output"]
    G --> J["install.sh installs catalogs and files"]
    K["English source strings"] --> I
    K --> UI["UI and installer fallback"]
```

## Risks / Trade-offs

- [Template normalization may hide a real message change] -> Normalize only creation metadata and source locations; test added, removed, and changed messages explicitly in tooling tests.
- [Strict completeness for `po/LINGUAS` blocks releases on minor translation misses] -> Document that locales enter `po/LINGUAS` only when complete; incomplete work lives unlisted and is never published until finished.
- [New translations may be inconsistent or contain terminology drift across five languages] -> Maintain the multilingual glossary, run catalog format checks in `scripts/i18n.sh check`, and require the per-locale verification checklist before release.
- [Locale-specific plural rules and regional codes can be misconfigured] -> Validate `Plural-Forms` and headers per catalog, test singular/plural counts for each shipped locale, and normalize `pt_BR`/`pt-BR` in installer resolution.
- [Installer downloads an extra asset and may add latency] -> Fetch a single tiny `.mo` only when `gettext` is present; failure is silent and bounded; no localization failure can abort installation.
- [`gettext` may be absent on minimal Ubuntu systems] -> Fall back to English; document the optional behavior and test the missing-command path without adding a required package.
- [Translated shell templates can break `printf` if placeholders are mistranslated] -> Use complete messages with gettext format checks and positional placeholders; detect format errors during `scripts/i18n.sh check`.
- [Manual checklist may be skipped by contributors] -> Make `scripts/i18n.sh check` the hard gate for automated invariants and link the checklist from the Adding a Locale workflow and contributor guide.
- [New release assets change the fixed four-asset expectation] -> Update workflow publishing/tests to derive expected assets from `po/LINGUAS` and fail if a shipped locale asset is missing.

## Migration Plan

1. Strengthen `scripts/i18n.sh`, `POTFILES`, and tests first so the existing Spanish catalog and release still pass; verify localized output is unchanged when no installer catalog is present.
2. Add complete catalogs for `fr`, `de`, `pt_BR`, and `it`, refresh `es`, and list all five in `po/LINGUAS`; add the multilingual glossary and locale-verification documentation.
3. Add installer gettext messages and translations to all five catalogs, extend release packaging to emit/publish locale `.mo` assets, and update installer bootstrap/tests with strict English fallback.
4. Update contributor/install/installation navigation pages and the changelog, then run the full strict verification suite.
5. Rollback is straightforward: revert installer localization and locale-asset publishing together, keep the text-only catalogs, and restore the previous validation scope if needed without touching note data or user preferences.
