# Spec Delta

## MODIFIED Requirements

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
