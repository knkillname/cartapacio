# internationalization Specification

## Purpose

Lets Cartapacio present interface text, formatting, and desktop metadata in the user's locale using source-only gettext catalogs, locale-aware formatting, and complete translatable messages.

## Requirements

### Requirement: Runtime localization and locale directory resolution
The application MUST initialize localization before rendering the Vue interface, load compiled message catalogs through the shared TypeScript i18n runtime, and resolve catalog directories from the explicit `CARTAPACIO_LOCALEDIR` environment variable when set, otherwise from installed or development catalog locations. When a locale or message is unavailable, both renderer and host MUST fall back to the untranslated English source string without failing.

#### Scenario: Translated message is displayed
- **WHEN** the application runs with a supported locale whose bundled or compiled catalog contains a translated message
- **THEN** the user interface displays the translated message instead of the English source string

#### Scenario: Missing translation falls back to English
- **WHEN** the active locale is unsupported or a specific message is untranslated
- **THEN** the application displays the original English source string and continues normally

#### Scenario: Explicit locale directory is honored
- **WHEN** `CARTAPACIO_LOCALEDIR` points to a directory containing compiled message catalogs
- **THEN** the application loads translations from that directory before considering installed or development fallbacks

### Requirement: Translatable interface text
All user-visible interface text MUST be translatable, including labels, buttons, headings, menu items, tooltips, accessible names, dialog text, toasts, error messages, and capability or plugin display metadata. Every user-facing message MUST be a complete translatable string rather than a sentence assembled from independently translated fragments.

#### Scenario: Accessible text is localized
- **WHEN** a control exposes an accessible name or tooltip in a supported locale
- **THEN** the accessible text uses the translated complete message rather than an English fragment

#### Scenario: Dialog and metadata text is localized
- **WHEN** a dialog, toast, menu item, or capability/plugin descriptor is shown in a supported locale
- **THEN** its user-facing text comes from the active translation catalog

### Requirement: Templates with positional placeholders and plurals
Messages with dynamic values MUST use complete translatable templates with positional placeholders that translators can reorder. Messages whose wording depends on a count MUST select singular or plural forms through gettext plural rules for the active locale.

#### Scenario: Complete message with reordered placeholders
- **WHEN** a translated template reorders its positional placeholders relative to the English source
- **THEN** the application renders the dynamic values in the order specified by the translation

#### Scenario: Count-dependent message uses plural forms
- **WHEN** interface text depends on a number of items
- **THEN** the application selects the singular or plural form through gettext plural rules for the active locale

### Requirement: Locale-aware display formatting
Calendar month and weekday names, date displays, and file size labels MUST be formatted through locale-aware platform formatting rather than hardcoded English arrays or units. Technical note or storage serialization formats MUST remain unchanged.

#### Scenario: Calendar heading follows the active locale
- **WHEN** the sidebar journal calendar displays a month in a translated locale
- **THEN** its month heading and weekday labels use that locale's month and weekday names while keeping the calendar grid and entry behavior unchanged

#### Scenario: File sizes follow the active locale
- **WHEN** the Resource Explorer displays a file size in a translated locale
- **THEN** the size and its units use locale-aware formatting with the active locale's decimal separator

### Requirement: Typed domain failures and localized presentation
Notebook domain errors MUST expose structured path-problem variants instead of free-form English reason strings. The presentation layer MUST map domain and runtime failures to complete localized user-facing messages that preserve existing UI state, wrapping technical filesystem detail in a localized template, and MUST NOT concatenate an English prefix with a domain reason fragment or show raw English domain reasons in user-facing UI.

#### Scenario: Hidden path is reported as a complete message
- **WHEN** a resource operation fails because the path contains a hidden component
- **THEN** the interface shows the complete localized resource-name message for that path problem and no raw domain reason text

#### Scenario: Filesystem failure is wrapped in a localized template
- **WHEN** a page or resource operation fails with an underlying filesystem error
- **THEN** the interface shows a complete localized message containing the technical error detail and preserves the existing failure state

### Requirement: Localized access keys and accessible labels
Access-key allocation MUST operate on translated labels, supporting Unicode letters and preserving unique mnemonics per window or dialog, while explicit accessible names MUST remain free of mnemonic markers. Labels without usable characters MUST remain usable without a mnemonic instead of failing.

#### Scenario: Mnemonics are allocated for a translated label
- **WHEN** a dialog or window is built in a translated locale with non-ASCII labels
- **THEN** available labels receive unique mnemonics derived from the translated text and accessible names contain the plain translated label without underscore markers

#### Scenario: Label without usable letters
- **WHEN** a translated label contains no character suitable for a mnemonic
- **THEN** the control still renders and behaves normally without an access key

### Requirement: Source-only translation catalogs
The repository MUST store translation sources only as UTF-8 text files, including a gettext template, `po/<locale>/LC_MESSAGES/*.po` catalogs, and a `POTFILES` inventory. Compiled `.mo` catalogs and generated localized desktop files MUST NOT be stored in the repository; they MUST be generated only in ignored build or release staging directories and MUST be covered by ignore rules.

#### Scenario: Repository contains no compiled catalogs
- **WHEN** the repository tree is inspected after checkout or development builds
- **THEN** it contains source `.pot` and `.po` files but no `.mo` files or generated localized desktop entries

#### Scenario: Local development compiles catalogs into ignored output
- **WHEN** a developer compiles translations for local verification
- **THEN** compiled `.mo` files are written under an ignored build or target directory and can be loaded through the development locale fallback

#### Scenario: Release compiles catalogs from source
- **WHEN** a release tag is built
- **THEN** the release workflow compiles `.mo` files from the source `.po` catalogs into release staging output only

### Requirement: Localized desktop entry
The repository MUST provide a `.desktop.in` source template, and release packaging MUST generate the installed `.desktop` entry from that template and source translation catalogs so `Name`, `Comment`, and `Keywords` are localized while retaining the application identity and executable behavior.

#### Scenario: Release desktop entry contains translations
- **WHEN** a release archive is built with translated desktop catalog strings
- **THEN** the packaged desktop entry contains the localized `Name`, `Comment`, and `Keywords` entries alongside the default English values and an executable `Exec` path handled by the installer

#### Scenario: English desktop entry remains available
- **WHEN** a locale has no desktop translation
- **THEN** the generated desktop entry retains the source English `Name`, `Comment`, and `Keywords` values

### Requirement: Catalog extraction and validation workflow
Repository tooling MUST extract translatable strings from the documented TypeScript, Vue, desktop-template, and shell-installer sources, maintain the gettext template and catalogs as text, verify template freshness, catalog syntax and headers, and enforce repository binary-free rules. `po/LINGUAS` MUST define the complete shipped-locale set; unlisted work-in-progress catalogs MAY be partial and MUST NOT be shipped.

#### Scenario: Extraction covers translatable sources
- **WHEN** the extraction check runs against the source tree
- **THEN** it discovers translatable strings from all listed TypeScript, Vue, desktop-template, and shell-installer sources and fails when a listed file or extraction call is missing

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
