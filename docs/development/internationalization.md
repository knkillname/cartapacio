---
mime: application/x-cartapacio-note
title: Internationalization
created: 2026-12-17T12:00:00+00:00
updated: 2026-12-19T00:20:00+00:00
tags:
  - documentation
  - development
  - i18n
---

# Internationalization

Cartapacio uses GNU gettext to present interface text, dates, file sizes, error messages, and desktop metadata in the user's locale. The `src/i18n/` domain provides the runtime helpers; core modules call them without depending on GTK.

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

- `POTFILES` lists every source file that contains translatable strings, including Rust sources, the desktop template, and `install.sh`.
- `po/cartapacio.pot` is the gettext template.
- `po/<locale>/LC_MESSAGES/cartapacio.po` holds translations for one locale.
- `po/LINGUAS` lists the shipped translated locales.
- `packaging/io.github.cartapacio.Cartapacio.desktop.in` is the desktop-entry template.

Compiled `.mo` catalogs and generated `.desktop` entries are never committed. They are generated only in ignored build output (`target/`) or release staging directories. `.gitignore` ignores `*.mo`, and `scripts/i18n.sh check` rejects tracked compiled catalogs or generated desktop entries.

## Writing translatable strings

Use the helpers from `cartapacio::i18n` (`t`, `tn`, `tf`, and `tnf`) instead of hardcoded user-facing strings. Keep messages complete rather than concatenating fragments, use positional placeholders (`%1$s`, `%2$d`) when translators may need to reorder values, and use plural helpers for count-dependent text. Translations may include a single `_` before a letter to choose a mnemonic for controls that use access keys.

Add every source file containing translatable calls to `POTFILES` before running extraction. Shell messages in `install.sh` use the `translate` and `translate_format` helpers extracted by `scripts/i18n.sh extract`.

## Catalog workflow

From the project root:

```bash
# Validate the template, catalogs, headers, shipped completeness, and source-only rules
scripts/i18n.sh check

# Regenerate po/cartapacio.pot after changing source strings or POTFILES
scripts/i18n.sh extract

# Compile shipped development catalogs into the ignored target/locale directory
scripts/i18n.sh compile

# Generate the localized desktop entry into a staging path
scripts/i18n.sh desktop target/cartapacio.desktop
```

`scripts/i18n.sh compile` writes `.mo` files only for locales listed in `po/LINGUAS` and only under the requested output directory, defaulting to `target/locale`. The debug build resolves that directory automatically; set `CARTAPACIO_LOCALEDIR` to test another compiled catalog directory. Installed builds read catalogs from `$PREFIX/share/locale`, which `install.sh` populates from the release archive.

Each catalog must contain a matching `Language` header, a UTF-8 `Content-Type`, and a valid `Plural-Forms` declaration. `scripts/i18n.sh check` requires `POTFILES` to exist, list existing files, and include `install.sh` and the desktop template; it rejects stale templates, malformed catalogs, mismatched or missing headers, invalid plural rules or plural message shapes, and incomplete or fuzzy catalogs listed in `po/LINGUAS`.

## Updating catalogs with msgmerge

After regenerating the template, merge new and changed strings into each shipped catalog while preserving existing translations:

```bash
scripts/i18n.sh extract
while IFS= read -r locale; do
  case "$locale" in "" | \#*) continue ;; esac
  msgmerge --update --backup=none "po/${locale}/LC_MESSAGES/cartapacio.po" po/cartapacio.pot
done < po/LINGUAS
scripts/i18n.sh check
```

`msgmerge` marks new strings untranslated and changed strings fuzzy. Resolve every new or fuzzy message in each shipped catalog, run `scripts/i18n.sh check`, then re-run `scripts/i18n.sh compile` and the locale checks. Never commit generated `.mo` files.

## Pre-1.0 string freeze

Before the 1.0 release:

1. Finish planned UI, capability, plugin, and installer string changes, and land all user-facing messages in source.
2. Regenerate `po/cartapacio.pot` with `scripts/i18n.sh extract`, merge it into all shipped catalogs with `msgmerge`, and complete translations for `es`, `fr`, `de`, `pt_BR`, and `it`.
3. Run `scripts/i18n.sh check`, `cargo test`, and the [Locale Verification](locale-verification.md) checklist. Confirm `po/LINGUAS` contains only complete shipped locales.
4. Announce the string freeze with the frozen commit or release branch, the shipped locale set, and the exception process for critical fixes.
5. After the freeze, make any necessary string change by repeating `extract`, `msgmerge`, translation, `check`, and the affected locale verification before release. Record the exception in the release notes. If a string change cannot be translated in time, do not publish an incomplete shipped catalog; keep the locale out of `po/LINGUAS` and the release only by explicit release decision.

## Collaborative translation workflow

Cartapacio is ready for collaborative platforms such as Weblate without committing platform-specific configuration, credentials, webhooks, or generated catalogs:

- Synchronize `po/cartapacio.pot` and the `po/<locale>/LC_MESSAGES/cartapacio.po` files as source text. Keep `po/LINGUAS` as the release list of complete shipped locales; work-in-progress platform locales can remain unlisted until complete.
- Share the [Translation Glossary](translation-glossary.md) with translators and preserve the do-not-translate guidance and placeholder rules.
- Import platform updates as `.po` changes, run `scripts/i18n.sh check`, and resolve fuzzy or new messages locally with the `msgmerge` workflow above.
- Keep compiled `.mo` catalogs and generated desktop entries out of version control. Development compiles them under `target/locale`; release packaging compiles shipped locales into staging and publishes `cartapacio-locale-<locale>.mo` assets for the localized installer.

## Adding a locale

1. Create `po/<locale>/LC_MESSAGES/cartapacio.po` from `po/cartapacio.pot` with `msginit` or a gettext editor, fill the translator header including the matching `Language` value, UTF-8 `Content-Type`, and locale-appropriate `Plural-Forms`, and translate every message using the [Translation Glossary](translation-glossary.md).
2. Validate the catalog with `scripts/i18n.sh check`, compile with `scripts/i18n.sh compile`, and complete the [Locale Verification](locale-verification.md) checklist. Add the locale to `po/LINGUAS` only when the catalog is complete and verified.
3. Commit only the `.po` source and `po/LINGUAS` change; leave generated `.mo` files and desktop entries untracked.

Release workflows validate catalogs, compile `.po` sources into the archive's `share/locale/<locale>/LC_MESSAGES/cartapacio.mo` paths, generate the localized desktop entry with `msgfmt --desktop`, and publish one `cartapacio-locale-<locale>.mo` asset for each shipped locale. The development container includes GNU gettext (`xgettext`, `msgfmt`, `msgcat`, `msgcmp`, and `msgmerge`). Automated tests exercise extraction, validation, compilation, desktop generation, all shipped locale catalogs and fallbacks, and local installer installation/update flows.

See also: [Translation Glossary](translation-glossary.md), [Locale Verification](locale-verification.md), [Verification](verification.md), and [Installation](../installation.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
