# Proposal

## Why

All Cartapacio user-facing text, calendar dates, file sizes, desktop metadata, and domain error reasons are currently hardcoded in English, so the application cannot be translated into other languages and does not follow the GNOME HIG guidance on translatable, locale-aware interface text. The project also forbids storing compiled binaries in the repository, so translations must remain source-only while compiled catalogs are produced during release packaging and local development.

## What Changes

- Add a gettext-based internationalization layer with runtime locale initialization, translation/plural/interpolation helpers, and documented locale directory resolution.
- Extract all user-facing UI text, accessible names, tooltips, toasts, dialog messages, capability and plugin descriptors, and desktop metadata into a source-only gettext catalog (`po/cartapacio.pot` and `po/<lang>/LC_MESSAGES/*.po`), with `POTFILES` and extraction/check tooling.
- Keep compiled `.mo` catalogs out of the repository; generate them only in ignored build/staging directories for development and release packaging, and install them with released archives.
- Replace fragmented concatenated messages and manual plural handling with complete translatable templates and `ngettext`.
- Replace hardcoded English calendar month/weekday names and manual byte-size formatting with locale-aware GLib formatting.
- Replace free-form `InvalidPath` reason strings in notebook domain errors with typed path problems; presentation code in `src/app` maps errors to complete localized messages.
- Localize mnemonic allocation against translated labels while keeping accessible names free of mnemonic markers, and localize capability/plugin display metadata without introducing GTK dependencies into core modules.
- Localize the desktop entry by generating a release desktop file from a `.desktop.in` source template, and ship locale catalogs in release archives/installer layouts.
- Add gettext tooling to the development container, catalog validation to release/CI workflows, tests for localization helpers and error mapping, and a development documentation page explaining the workflow.

## Capabilities

### New Capabilities

- `internationalization`: gettext-based runtime localization, translatable UI and desktop text, locale-aware date/size formatting, structured-error presentation, localized mnemonics, and source-only translation catalogs with compiled-only-at-build artifacts.

### Modified Capabilities

- `development-environment`: adds gettext extraction and catalog compilation tools to the development container and documentation for local catalog workflows.
- `release-installer`: release archives and installer layouts include compiled translation catalogs and localized desktop metadata generated from source templates at packaging time.

## Impact

- Affected code: new `src/i18n/` domain module; `src/main.rs` initialization; strings across `src/app/`, `src/capabilities/`, `src/plugins/`, `src/notebook/`, and related tests; new `po/`, `POTFILES`, and `.desktop.in`; `.gitignore`.
- Dependencies: adds the `gettext-rs` crate (or equivalent minimal gettext binding); `gettext` tooling (`xgettext`, `msgfmt`, `msgmerge`) in development/CI environments.
- Packaging: `install.sh`, `.github/workflows/release.yml`, `.devcontainer/Dockerfile`, and `packaging/io.github.cartapacio.Cartapacio.desktop.in`.
- Constraints: no compiled `.mo` or generated desktop files stored in the repository; source `.po`/`.pot` files are UTF-8 text. User-facing strings remain in English as the message source per project conventions.
