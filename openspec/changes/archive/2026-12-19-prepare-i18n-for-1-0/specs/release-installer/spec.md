# Spec Delta

## MODIFIED Requirements

### Requirement: Release archive packaging and publication
A GitHub Actions workflow MUST run on `v*` tags, validate the tag against `Cargo.toml`, build release binaries on Ubuntu 26.04 for `x86_64` and `aarch64`, validate shipped catalogs and headers, generate the localized desktop entry, compile shipped catalogs into staging, and publish archives, SHA-256 checksums, and `cartapacio-locale-<locale>.mo` assets for every shipped locale. The 1.0 set MUST include `es`, `fr`, `de`, `pt_BR`, and `it`.

#### Scenario: Tag release assets
- **WHEN** a matching version tag such as `v0.1.0` is pushed
- **THEN** the workflow publishes `cartapacio-linux-x86_64.tar.gz`, `cartapacio-linux-aarch64.tar.gz`, their `.sha256` files, and `cartapacio-locale-es.mo`, `cartapacio-locale-fr.mo`, `cartapacio-locale-de.mo`, `cartapacio-locale-pt_BR.mo`, and `cartapacio-locale-it.mo`, where each archive contains the binary, generated localized desktop entry, icon, `LICENSE`, and compiled catalogs for all shipped locales under one top-level directory

#### Scenario: No compiled translation artifacts are committed
- **WHEN** the repository tree is inspected
- **THEN** it contains only `.pot` and `.po` translation sources and the `.desktop.in` template, with no `.mo` catalogs or generated localized desktop entries stored in version control

#### Scenario: Version mismatch fails
- **WHEN** a pushed `v*` tag does not match the `Cargo.toml` package version
- **THEN** the workflow fails before publishing a release

#### Scenario: Invalid shipped catalog fails before publishing
- **WHEN** a shipped catalog has invalid syntax, missing required headers, a stale template, or untranslated or fuzzy messages
- **THEN** the workflow fails before publishing any release assets

#### Scenario: Work-in-progress catalogs are not published
- **WHEN** a syntactically valid catalog is not listed in `po/LINGUAS`
- **THEN** release packaging excludes that locale from the archive, generated desktop entry, and published locale assets

## ADDED Requirements

### Requirement: Localized installer output
`install.sh` MUST translate its user-facing help, diagnostics, progress, update, and success messages through the shared gettext catalog when a matching `cartapacio-locale-<locale>.mo` asset and the system `gettext` command are available, including for `es`, `fr`, `de`, `pt_BR`, and `it`. Missing localization support or an unavailable catalog MUST fall back silently to English without changing installer behavior, exit status, or file-safety guarantees.

#### Scenario: Matching locale translates installer output
- **WHEN** a user runs the installer with a locale that matches a published catalog asset for the selected release and `gettext` is available
- **THEN** the installer displays its help, error, progress, update, and success messages using the translated catalog messages

#### Scenario: Regional locales resolve to their shipped catalog
- **WHEN** the active locale resolves to Brazilian Portuguese, such as `pt_BR.UTF-8` or a hyphenated `pt-BR` locale identifier
- **THEN** the installer normalizes the locale name, downloads `cartapacio-locale-pt_BR.mo`, and displays Brazilian Portuguese messages

#### Scenario: Unsupported or missing catalog falls back to English
- **WHEN** the selected locale has no matching release catalog asset, English is selected, or the catalog cannot be downloaded or loaded
- **THEN** the installer proceeds in English without reporting a localization failure or changing its normal output flow

#### Scenario: Missing gettext command falls back to English
- **WHEN** the system `gettext` command is unavailable
- **THEN** the installer skips catalog localization, displays English messages, and completes installation, update, or repair normally

#### Scenario: Localization never weakens install safety
- **WHEN** localization is unavailable or falls back to English and installation, update, reinstallation, checksum validation, or dependency handling succeeds or fails
- **THEN** file replacement, failure preservation, exit status, and output semantics remain identical to the English installer behavior
