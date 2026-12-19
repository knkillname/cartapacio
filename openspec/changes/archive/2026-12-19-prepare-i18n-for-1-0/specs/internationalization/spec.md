# Spec Delta

## MODIFIED Requirements

### Requirement: Catalog extraction and validation workflow
Repository tooling MUST extract translatable strings from the inventory of documented sources, including the shell installer, maintain the gettext template and catalogs as text, verify template freshness and catalog syntax and headers, and enforce repository binary-free rules. `po/LINGUAS` MUST define the complete shipped-locale set; unlisted work-in-progress catalogs MAY be partial and MUST NOT be shipped.

#### Scenario: Extraction covers translatable sources
- **WHEN** the extraction check runs against the source tree
- **THEN** it discovers the translatable strings from all listed source files, including Rust sources, the desktop template, and the shell installer, and fails when a listed file or extraction keyword is missing

#### Scenario: Invalid catalog is rejected
- **WHEN** a `.po` catalog contains malformed gettext syntax
- **THEN** the validation check exits non-zero and reports the offending catalog

#### Scenario: Stale template is rejected
- **WHEN** translatable source strings change without regenerating the gettext template
- **THEN** the validation check exits non-zero and identifies the outdated template

#### Scenario: Required catalog headers are enforced
- **WHEN** a catalog is missing a matching `Language` header, UTF-8 `Content-Type`, or valid `Plural-Forms` declaration, or the locale directory does not match the header
- **THEN** the validation check exits non-zero and reports the offending catalog

#### Scenario: Shipped locales are complete and work-in-progress locales are not shipped
- **WHEN** a locale listed in `po/LINGUAS` has an untranslated or fuzzy message
- **THEN** the validation check exits non-zero and reports the incomplete shipped catalog
- **WHEN** a catalog not listed in `po/LINGUAS` is syntactically valid but incomplete
- **THEN** validation accepts its text source while compilation and release packaging exclude it from shipped locales

## ADDED Requirements

### Requirement: Supported 1.0 interface languages
Cartapacio 1.0 MUST support English as the source language and fallback plus complete shipped translation catalogs for Spanish (`es`), French (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`). Every translated locale MUST have a complete catalog with locale-appropriate `Language` and `Plural-Forms` headers and MUST be listed in `po/LINGUAS`; English MUST NOT require a separate compiled catalog.

#### Scenario: Supported locales are complete and listed
- **WHEN** the 1.0 translation catalogs are validated
- **THEN** `po/LINGUAS` contains `es`, `fr`, `de`, `pt_BR`, and `it`, and each matching `po/<locale>/LC_MESSAGES/cartapacio.po` catalog is complete with no untranslated or fuzzy messages

#### Scenario: English remains the source and fallback language
- **WHEN** the active locale is English, unsupported, or backed by an unavailable catalog
- **THEN** the interface uses the English source messages without requiring an English translation catalog or a locale asset

#### Scenario: Brazilian Portuguese regional locale is recognized
- **WHEN** the active locale resolves to Brazilian Portuguese at runtime or during release checks
- **THEN** the `pt_BR` catalog is selected and its locale-specific plural forms and desktop metadata are used

### Requirement: Translation glossary and string-freeze workflow
Documentation MUST provide a product translation glossary for core Cartapacio concepts with canonical English source terms and guidance for every shipped translated locale, and MUST document the pre-1.0 string-freeze process, `msgmerge` catalog updates, and repository conventions for collaborative translation platforms such as Weblate without committing platform credentials or generated catalogs.

#### Scenario: Glossary guides consistent terminology
- **WHEN** a translator reads the translation glossary
- **THEN** it provides canonical English source terms, Spanish, French, German, Brazilian Portuguese, and Italian renderings, definitions, and do-not-translate guidance for notebook, page, Read view, Edit view, resource, capability, plugin, task, journal, properties, and related interface terms

#### Scenario: String freeze is documented
- **WHEN** a maintainer prepares the 1.0 release
- **THEN** the documentation describes closing planned UI strings, regenerating and validating the template, announcing the freeze, and handling any necessary post-freeze string changes

#### Scenario: Collaborative translation workflow is documented
- **WHEN** a translator updates catalogs from a collaborative translation platform or locally
- **THEN** the documentation shows the `extract` and `msgmerge` workflow, preserves the source-only catalog policy, and explains that compiled catalogs are generated only by development or release tooling

### Requirement: Locale readiness verification
Every shipped locale MUST be verified before release for plural forms, locale-aware dates, times, and file sizes, unique mnemonics without key conflicts, translated accessible names, tooltips, and toasts, localized desktop metadata with an intact `Exec`, and English fallback when translations are unavailable. Verification MUST cover `es`, `fr`, `de`, `pt_BR`, and `it` and combine automated checks with a documented manual checklist.

#### Scenario: Multi-category plural forms are verified
- **WHEN** a shipped locale defines multiple plural categories such as `nplurals=3`
- **THEN** runtime plural selection resolves the correct translated form and catalog validation rejects an invalid `Plural-Forms` declaration or wrong plural message shape

#### Scenario: Each shipped locale's plural rules are verified
- **WHEN** a shipped locale such as French (`n > 1`) or German, Spanish, Brazilian Portuguese, or Italian (`n != 1`) is verified before release
- **THEN** singular and plural interface counts render the correct translated form for that locale

#### Scenario: Dates, times, and file sizes are verified in the locale
- **WHEN** a locale is verified before release
- **THEN** calendar month and weekday names, displayed timestamps, and resource file sizes are checked for locale-aware formatting while technical storage formats remain unchanged

#### Scenario: Mnemonics and key conflicts are verified
- **WHEN** dialogs, menus, and other keyed surfaces render translated labels with non-ASCII letters
- **THEN** access keys remain unique per surface, avoid collisions, and accessible names contain no mnemonic markers

#### Scenario: Accessible text, tooltips, and toasts are translated
- **WHEN** a shipped locale is verified
- **THEN** accessible labels, tooltips, and toasts use translated complete messages and the manual checklist covers their visible and assistive-technology presentation

#### Scenario: Desktop metadata and executable behavior are verified
- **WHEN** the desktop entry is generated for each shipped locale
- **THEN** the localized `Name`, `Comment`, and `Keywords` values are present alongside the default English values and `Exec` remains valid when installed

#### Scenario: Missing translations fall back to English
- **WHEN** the active locale or catalog is unavailable, or a specific message is untranslated or fuzzy
- **THEN** the interface displays the English source string and continues normally without failing
