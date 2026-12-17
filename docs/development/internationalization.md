---
mime: application/x-cartapacio-note
title: Internationalization
created: 2026-12-17T12:00:00+00:00
updated: 2026-12-17T19:35:00+00:00
tags:
  - documentation
  - development
  - i18n
---

# Internationalization

Cartapacio uses GNU gettext to present interface text, dates, file sizes, error messages, and desktop metadata in the user's locale. The `src/i18n/` domain provides the runtime helpers; core modules call them without depending on GTK.

## Source-only policy

Only text translation sources are versioned in the repository:

- `POTFILES` lists every source file that contains translatable strings.
- `po/cartapacio.pot` is the gettext template.
- `po/<locale>/LC_MESSAGES/cartapacio.po` holds translations for one locale when available.
- `po/LINGUAS` lists translated locales.
- `packaging/io.github.cartapacio.Cartapacio.desktop.in` is the desktop-entry template.

Compiled `.mo` catalogs and generated `.desktop` entries are never committed. They are generated only in ignored build output (`target/`) or release staging directories. `.gitignore` ignores `*.mo`, and `scripts/i18n.sh check` rejects tracked compiled catalogs or generated desktop entries.

The repository currently includes a complete Spanish (`es`) catalog at `po/es/LC_MESSAGES/cartapacio.po`, listed in `po/LINGUAS`.

## Writing translatable strings

Use the helpers from `cartapacio::i18n` (`t`, `tn`, `tf`, and `tnf`) instead of hardcoded user-facing strings. Keep messages complete rather than concatenating fragments, use positional placeholders (`%1$s`, `%2$d`) when translators may need to reorder values, and use plural helpers for count-dependent text. Translations may include a single `_` before a letter to choose a mnemonic for controls that use access keys.

Add every source file containing translatable calls to `POTFILES` before running extraction.

## Catalog workflow

From the project root:

```bash
# Validate the template, any .po catalogs, and source-only rules
scripts/i18n.sh check

# Regenerate po/cartapacio.pot after changing source strings or POTFILES
scripts/i18n.sh extract

# Compile development catalogs into the ignored target/locale directory
scripts/i18n.sh compile

# Generate a localized desktop entry into a staging path
scripts/i18n.sh desktop target/cartapacio.desktop
```

`scripts/i18n.sh compile` writes `.mo` files only under the requested output directory, defaulting to `target/locale`. The debug build resolves that directory automatically; set `CARTAPACIO_LOCALEDIR` to test another compiled catalog directory. Installed builds read catalogs from `$PREFIX/share/locale`, which `install.sh` populates from the release archive.

## Adding a locale

1. Create `po/<locale>/LC_MESSAGES/cartapacio.po` from `po/cartapacio.pot` with `msginit` or a gettext editor, fill the translator header including `Plural-Forms`, and add the locale code to `po/LINGUAS`.
2. Validate the catalog with `scripts/i18n.sh check`, then compile and run locally with `scripts/i18n.sh compile` (or set `CARTAPACIO_LOCALEDIR`).
3. Commit only the `.po` source and `po/LINGUAS` change; leave generated `.mo` files and desktop entries untracked.

Release workflows validate catalogs, compile `.po` sources into the archive's `share/locale/<locale>/LC_MESSAGES/cartapacio.mo` paths, and generate the localized desktop entry with `msgfmt --desktop`. The development container includes GNU gettext (`xgettext`, `msgfmt`, and `msgmerge`). Automated tests exercise catalog loading, completeness of the Spanish catalog, extraction, validation, compilation, desktop generation, and local installer installation/update flows.

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
