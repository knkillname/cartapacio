---
mime: application/x-cartapacio-note
title: Internationalization
created: 2026-12-17T12:00:00+00:00
updated: 2026-12-29T14:00:00+00:00
tags:
  - documentation
  - development
  - i18n
---

# Internationalization

Cartapacio uses GNU gettext message catalogs to present interface text, dates, file sizes, error messages, desktop metadata, and installer output in the user's locale. The runtime helpers live in the pure TypeScript core under `src/core/i18n/` (translation lookup/fallback, positional formatting, plural-rule evaluation, locale normalization, and mnemonics) and are re-exported for the Vue renderer under `src/renderer/src/i18n/`; the Electron host loads compiled catalogs for main-process strings and sends the selected catalog/preferred locales to the renderer.

## Supported languages

English is the source language and runtime fallback; it needs no compiled translation catalog. The 1.0 release ships complete translation catalogs for five additional languages:

| Language | Locale | Catalog | Notes |
| --- | --- | --- | --- |
| English | `en` | source strings | source language and fallback |
| Spanish | `es` | `po/es/LC_MESSAGES/cartapacio.po` | complete shipped catalog |
| French | `fr` | `po/fr/LC_MESSAGES/cartapacio.po` | complete shipped catalog; plural rule `n > 1` |
| German | `de` | `po/de/LC_MESSAGES/cartapacio.po` | complete shipped catalog |
| Brazilian Portuguese | `pt_BR` | `po/pt_BR/LC_MESSAGES/cartapacio.po` | complete shipped catalog; plural rule `n > 1` |
| Italian | `it` | `po/it/LC_MESSAGES/cartapacio.po` | complete shipped catalog |

`po/LINGUAS` is the authoritative list of shipped locales: `es`, `fr`, `de`, `pt_BR`, and `it`. A work-in-progress catalog not listed in `po/LINGUAS` may remain as a valid text source and can be incomplete, but it is excluded from compiled output, generated desktop entries, release archives, and installer locale assets. Add a locale to `po/LINGUAS` only when its catalog is complete and verified.

Use the [Translation Glossary](translation-glossary.md) for consistent product terminology and the [Locale Verification](locale-verification.md) checklist before shipping a locale.

## Source-only policy

Only text translation sources are versioned in the repository:

- `po/POTFILES` lists every TypeScript/Vue source file containing `t`, `tn`, `tf`, or `tnf` translatable calls, plus `packaging/io.github.cartapacio.Cartapacio.desktop.in` and `install/install-linux.sh`.
- `po/cartapacio.pot` is the gettext template.
- `po/<locale>/LC_MESSAGES/cartapacio.po` holds translations for one locale.
- `po/LINGUAS` lists the shipped translated locales.
- `packaging/io.github.cartapacio.Cartapacio.desktop.in` is the desktop-entry template.

Compiled `.mo` catalogs, compiled JSON catalogs, and generated `.desktop` entries are never committed. They are generated only in ignored build output (`target/`, `out/`, `dist/`) or release staging directories. `scripts/i18n/i18n.sh check` / `node --import tsx scripts/i18n/i18n.ts check` rejects tracked compiled catalogs or generated desktop entries.

## Writing translatable strings

In the Vue renderer, use the reactive helpers from `src/renderer/src/i18n/` (`t`, `tn`, `tf`, and `tnf`) instead of hardcoded user-facing strings. In Electron main-process code and pure core modules, use the `I18n` runtime from `src/core/i18n/` (or the host `i18n` instance) with the same message helpers. Keep messages complete rather than concatenating fragments, use positional placeholders (`%1$s`, `%2$d`) when translators may need to reorder values, and use plural helpers for count-dependent text. Translations may include a single `_` before a letter to choose a mnemonic for controls that use access keys; accessible names strip those markers. Core domain errors carry structured codes and `pathProblem` kinds rather than raw English reasons; the renderer presentation helper maps hidden-path resource failures to complete localized messages and wraps filesystem failures in localized templates containing the technical detail.

The renderer bundles the raw source `.po` catalogs for the five shipped locales at build time so locale selection/fallback works offline even without a compiled catalog directory; when the host supplies a compiled JSON catalog (from `CARTAPACIO_LOCALEDIR`, `<app>/resources/locale`, or XDG/installed locale paths), that catalog overrides the bundled one. Native main-process strings, the desktop entry, and the installer use compiled catalogs.

Add every source file containing translatable calls to `po/POTFILES` before running extraction. Shell messages in `install/install-linux.sh` use the `translate` and `translate_format` helpers extracted by `scripts/i18n/i18n.ts extract`.

## Catalog workflow

From the project root:

```bash
# Validate the template, catalogs, headers, shipped completeness, and source-only rules
scripts/i18n/i18n.sh check

# Regenerate po/cartapacio.pot after changing source strings or `po/POTFILES`
scripts/i18n/i18n.sh extract

# Compile shipped development catalogs (MO + JSON) into the ignored target/locale directory
scripts/i18n/i18n.sh compile target/locale

# Generate the localized desktop entry into a staging path
scripts/i18n/i18n.sh desktop target/cartapacio.desktop
```

`scripts/i18n/i18n.ts compile [outDir]` writes `.mo` files under `<outDir>/<locale>/LC_MESSAGES/cartapacio.mo` and `cartapacio.<locale>.json` files only for locales listed in `po/LINGUAS`, defaulting to `target/locale`. The host locale adapter resolves `CARTAPACIO_LOCALEDIR` first, then `target/locale` in development or `<resources>/locale` / `share/locale` in packaged/installed builds. `install/install-linux.sh` populates `$PREFIX/share/locale` from the release archive.

Each catalog must contain a matching `Language` header, a UTF-8 `Content-Type`, and a valid `Plural-Forms` declaration. `scripts/i18n/i18n.sh check` requires `po/POTFILES` to exist, list existing files, and include `install/install-linux.sh` and the desktop template; it rejects stale templates, malformed catalogs, mismatched or missing headers, invalid plural rules or plural message shapes, and incomplete or fuzzy catalogs listed in `po/LINGUAS`.

## Updating catalogs with msgmerge

After regenerating the template, merge new and changed strings into each shipped catalog while preserving existing translations:

```bash
scripts/i18n/i18n.sh extract
while IFS= read -r locale; do
  case "$locale" in "" | \#*) continue ;; esac
  msgmerge --update --backup=none "po/${locale}/LC_MESSAGES/cartapacio.po" po/cartapacio.pot
done < po/LINGUAS
scripts/i18n/i18n.sh check
```

`msgmerge` marks new strings untranslated and changed strings fuzzy. Resolve every new or fuzzy message in each shipped catalog, run `scripts/i18n/i18n.sh check`, then re-run `scripts/i18n/i18n.sh compile` and the locale checks. Never commit generated `.mo` or `.json` catalogs.

## Pre-1.0 string freeze

Before the 1.0 release:

1. Finish planned UI, capability, plugin, and installer string changes, and land all user-facing messages in source.
2. Regenerate `po/cartapacio.pot` with `scripts/i18n/i18n.sh extract`, merge it into all shipped catalogs with `msgmerge`, and complete translations for `es`, `fr`, `de`, `pt_BR`, and `it`.
3. Run `scripts/i18n/i18n.sh check`, `npm test` (including the i18n unit/tooling/component suites), and the [Locale Verification](locale-verification.md) checklist. Confirm `po/LINGUAS` contains only complete shipped locales.
4. Announce the string freeze with the frozen commit or release branch, the shipped locale set, and the exception process for critical fixes.
5. After the freeze, make any necessary string change by repeating `extract`, `msgmerge`, translation, `check`, and the affected locale verification before release. Record the exception in the release notes. If a string change cannot be translated in time, do not publish an incomplete shipped catalog; keep the locale out of `po/LINGUAS` and the release only by explicit release decision.

## Collaborative translation workflow

Cartapacio is ready for collaborative platforms such as Weblate without committing platform-specific configuration, credentials, webhooks, or generated catalogs:

- Synchronize `po/cartapacio.pot` and the `po/<locale>/LC_MESSAGES/cartapacio.po` files as source text. Keep `po/LINGUAS` as the release list of complete shipped locales; work-in-progress platform locales can remain unlisted until complete.
- Share the [Translation Glossary](translation-glossary.md) with translators and preserve the do-not-translate guidance and placeholder rules.
- Import platform updates as `.po` changes, run `scripts/i18n/i18n.sh check`, and resolve fuzzy or new messages locally with the `msgmerge` workflow above.
- Keep compiled `.mo`/`.json` catalogs and generated desktop entries out of version control. Development compiles them under `target/locale`; release packaging compiles shipped locales into staging and publishes `cartapacio-locale-<locale>.mo` assets plus app-resource JSON catalogs for the localized installer and runtime.

## Adding a locale

1. Create `po/<locale>/LC_MESSAGES/cartapacio.po` from `po/cartapacio.pot` with `msginit` or a gettext editor, fill the translator header including the matching `Language` value, UTF-8 `Content-Type`, and locale-appropriate `Plural-Forms`, and translate every message using the [Translation Glossary](translation-glossary.md).
2. Validate the catalog with `scripts/i18n/i18n.sh check`, compile with `scripts/i18n/i18n.sh compile`, and complete the [Locale Verification](locale-verification.md) checklist. Add the locale to `po/LINGUAS` only when the catalog is complete and verified.
3. Commit only the `.po` source, `po/LINGUAS`, `po/POTFILES`, and any needed renderer source-catalog wiring; leave generated `.mo`/`.json` files and desktop entries untracked.

Release workflows validate catalogs, compile `.po` sources into the archive's `share/locale/<locale>/LC_MESSAGES/cartapacio.mo` and `resources/locale/cartapacio.<locale>.json` paths, generate the localized desktop entry with `msgfmt --desktop`, and publish one `cartapacio-locale-<locale>.mo` asset for each shipped locale. The development container/CI includes GNU gettext (`xgettext`, `msgfmt`, `msgcat`, `msgcmp`, and `msgmerge`). Automated tests exercise extraction, validation, compilation, desktop generation, all shipped locale catalogs and fallbacks, locale-aware formatting, and local installer installation/update flows.

See also: [Translation Glossary](translation-glossary.md), [Locale Verification](locale-verification.md), [Verification](verification.md), and [Installation](../installation.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
