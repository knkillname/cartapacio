# internationalization Specification

## Purpose

Lets Cartapacio present interface text, formatting, and desktop metadata in the user's locale using source-only gettext catalogs, locale-aware formatting, and complete translatable messages.

## Requirements

### Requirement: Runtime localization and locale directory resolution
The application MUST initialize the process locale and gettext bindings before constructing the user interface, and MUST resolve compiled message catalogs from the explicit `CARTAPACIO_LOCALEDIR` environment variable when set, otherwise from the installed prefix locale directory or the local development output directory. When a locale or message is unavailable, the application MUST fall back to the untranslated English source string without failing.

#### Scenario: Translated message is displayed
- **WHEN** the application runs with a supported locale whose compiled catalog contains a translated message
- **THEN** the user interface displays the translated message instead of the English source string

#### Scenario: Missing translation falls back to English
- **WHEN** the active locale is unsupported or a specific message is untranslated
- **THEN** the application displays the original English source string and continues normally

#### Scenario: Explicit locale directory is honored
- **WHEN** `CARTAPACIO_LOCALEDIR` points to a directory containing compiled message catalogs
- **THEN** the application loads translations from that directory before considering the installed or development fallbacks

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
Notebook domain errors MUST expose structured path-problem variants instead of free-form English reason strings. The presentation layer MUST map domain and runtime failures to complete localized user-facing messages, and MUST NOT concatenate an English prefix with a domain reason fragment or show raw English domain reasons in user-facing UI.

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
Repository tooling MUST extract translatable strings from the inventory of documented extractions, maintain the gettext template and catalogs as text, and verify catalog syntax and repository binary-free rules in automated checks.

#### Scenario: Extraction covers translatable sources
- **WHEN** the extraction check runs against the source tree
- **THEN** it discovers the translatable strings from all listed source files and fails when a listed file or extraction keyword is missing

#### Scenario: Invalid catalog is rejected
- **WHEN** a `.po` catalog contains malformed gettext syntax
- **THEN** the validation check exits non-zero and reports the offending catalog
