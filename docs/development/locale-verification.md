---
mime: application/x-cartapacio-note
title: Locale Verification
created: 2026-12-18T23:50:00+00:00
updated: 2026-12-29T14:00:00+00:00
tags:
  - documentation
  - development
  - i18n
---

# Locale Verification

Run this checklist for every shipped locale before a release: Spanish (`es`), French (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`). English (`en`) is the source language and fallback, so it has no translation catalog. Automated checks catch catalog structure and loading regressions; the manual checks verify locale-aware formatting and visible or assistive presentation that depends on the host desktop and installed locale data.

## Preparation

Install GNU gettext (`xgettext`, `msgfmt`, `msgcat`, `msgcmp`, `msgmerge`) and install the target locales on the host for complete date, weekday, month, and file-size checks. The development container may only provide `C`, `C.utf8`, and `en_US.utf8`; when a target locale is unavailable, use `LANGUAGE` with an installed `LANG` to verify catalog loading, and record that locale-aware date and size formatting still needs a host with the target locale installed. Check available locales with:

```bash
locale -a
```

Validate catalogs and compile local development catalogs before launching the Electron application:

```bash
scripts/i18n/i18n.sh check
node --import tsx scripts/i18n/i18n.ts compile target/locale
npm test -- tests/unit-core/i18n.test.ts tests/unit-core/i18n-tooling.test.ts tests/component/appearance-i18n.test.ts tests/unit-core/productivity-i18n.test.ts tests/component/productivity-ui.test.ts tests/docs.test.ts
```

The automated tests cover shipped catalog completeness, catalog headers, source-only rules, plural selection including a three-category fixture, localized desktop metadata, accessible names, tooltips, toasts, locale-aware `Intl` calendar month/weekday/date-time/file-size formatting, translated dialogs/menus/search/tasks/resources/properties/settings/location strings, and English fallback for missing, fuzzy, or unavailable translations.

## Run the application in each locale

Use `CARTAPACIO_LOCALEDIR` to load the compiled JSON catalogs (the renderer also bundles the source `.po` catalogs, and the host selects the active catalog before mount). Run each locale with its target locale installed when available:

```bash
LANGUAGE=es LANG=es_ES.UTF-8 CARTAPACIO_LOCALEDIR="$PWD/target/locale" npm run dev
LANGUAGE=fr LANG=fr_FR.UTF-8 CARTAPACIO_LOCALEDIR="$PWD/target/locale" npm run dev
LANGUAGE=de LANG=de_DE.UTF-8 CARTAPACIO_LOCALEDIR="$PWD/target/locale" npm run dev
LANGUAGE=pt_BR LANG=pt_BR.UTF-8 CARTAPACIO_LOCALEDIR="$PWD/target/locale" npm run dev
LANGUAGE=it LANG=it_IT.UTF-8 CARTAPACIO_LOCALEDIR="$PWD/target/locale" npm run dev
```

On a headless host, prefix commands with `xvfb-run -a`. If a target locale is not installed on the host, keep catalog loading active with `LANGUAGE=fr LANG=en_US.utf8 CARTAPACIO_LOCALEDIR="$PWD/target/locale" npm run dev` (and the corresponding `LANGUAGE` for each locale). Verify compatible formatting separately on a host that provides the target locale.

## Manual checklist

- [ ] **Catalog headers and warnings:** confirm `scripts/i18n/i18n.sh check` succeeds and `msgfmt --check --check-format` reports no warnings for each shipped catalog. Verify every catalog has a matching `Language` header, UTF-8 `Content-Type`, and valid `Plural-Forms`; check `po/LINGUAS` includes `es`, `fr`, `de`, `pt_BR`, and `it`, and no compiled `.mo` or `.json` catalogs or generated desktop entries are tracked.
- [ ] **Plural forms:** verify singular and plural messages render correctly in the target locale. Check a count of 0, 1, and 2 where the interface exposes a count: French and Brazilian Portuguese use the singular form for 0 and 1 and the plural form for 2 (`n > 1`), while Spanish, German, and Italian use the plural form for 0 and 2 and the singular form for 1 (`n != 1`). Confirm no plural form is empty, fuzzy, or marked untranslated in `scripts/i18n/i18n.sh check`.
- [ ] **Dates, times, and calendar labels:** open the journal calendar and Properties for a page with created and updated timestamps. Confirm month headings, weekday labels, dates, and times use the active locale's names and formatting for `es`, `fr`, `de`, `pt_BR`, and `it`, and that switching back to English restores English formatting. Confirm technical timestamps stored in note front matter remain unchanged.
- [ ] **File sizes:** open Resources for a page containing image and file assets in grid and list views. Confirm file sizes use the active locale's decimal separator, units, and spacing for each shipped locale, and that technical file paths and bytes remain unchanged.
- [ ] **Mnemonics and key conflicts:** hold `Alt` across Preferences, Notebook Settings, Properties, page dialogs, the page menu, and the main menu. Confirm each translated label with non-ASCII letters has one visible access key, keys are unique on each surface and do not collide, and labels without usable characters remain usable without a mnemonic. Confirm accessible names omit `_` markers.
- [ ] **Accessible names, tooltips, and toasts:** inspect the interface with the accessibility inspector or screen reader (for example Orca) and confirm the following use complete translated messages for every locale: accessible names such as `Page content`, `Resources Grid`, `Resources List`, and dialog controls; tooltips such as the Table of Contents toggle, sidebar expand/collapse controls, and page actions; and toasts such as `Page deleted`, `Resource deleted`, and `Couldn’t open page`. Confirm the visible text and assistive-technology text match and contain no untranslated fragments.
- [ ] **Desktop metadata and executable behavior:** run `scripts/i18n/i18n.sh desktop target/cartapacio.desktop` and inspect the generated entry. Confirm default English `Name`, `Comment`, and `Keywords` remain present, localized `Name[locale]`, `Comment[locale]`, and `Keywords[locale]` values exist for `es`, `fr`, `de`, `pt_BR`, and `it`, `Name` stays `Cartapacio`, and `Exec` remains valid for the installed or generated launcher. Install a release or run the installer test to confirm the desktop file opens Cartapacio.
- [ ] **Productivity plugin locale behavior:** with the default-enabled Productivity plugin (re-enable it in Notebook Settings if disabled) open the first-time layout setup for each shipped locale. Confirm plugin identity, view labels, empty/error states, accessible names, dates, durations, and suggested inbox/actions/waiting/someday/projects paths use that locale's names. Save the setup, switch the application language, and confirm labels translate while configured paths and note names stay unchanged; repeat with an unknown locale to confirm English suggestions fall back safely.
- [ ] **English fallback:** run with an unavailable locale or missing catalog (for example `LANGUAGE=xx LANG=en_US.utf8 CARTAPACIO_LOCALEDIR="$PWD/target/missing" npm run dev`) and confirm the interface starts normally in English. Verify an isolated untranslated or fuzzy message falls back to its English source without failing, and confirm `LANGUAGE=en` displays English source messages with no catalog asset required. Repeat the installer fallback checks in [Installation](../installation.md).

## Automated release gate

Before publishing a release, all of the following must pass on every shipped locale:

```bash
bash scripts/verify/verify.sh
scripts/i18n/i18n.sh check
scripts/i18n/i18n.sh compile target/locale
npm test -- tests/unit-core/i18n.test.ts tests/unit-core/i18n-tooling.test.ts tests/component/appearance-i18n.test.ts tests/docs.test.ts
```

Record any manual locale verification that could not be completed because a target locale was unavailable on the host, and complete it on a host with the required locale data before announcing the release.

## TypeScript/Vue verification record

The shared verification gate (`bash scripts/verify/verify.sh`) and focused i18n suites cover source PO parsing and compiled JSON catalog loading (`CARTAPACIO_LOCALEDIR` override plus `LANGUAGE`/`LC_ALL`/`LC_MESSAGES`/`LANG` precedence with English fallback), renderer bundle loading before mount, complete-message and positional/plural runtime checks, locale-aware `Intl` calendar month/weekday/date-time/file-size formatting, translated dialog/menu/search/tasks/resources/properties/settings/location strings and accessible labels, and component tests for Spanish UI/calendar/file-size rendering plus English fallback and locale catalog override. Manual locale verification still follows the checklist above (using `npm run dev` and `CARTAPACIO_LOCALEDIR` for host native strings); any locale unavailable on the verification host is recorded in the release checklist.

Record host-locale results in the [Release Checklist](release-checklist.md) before tagging a release.

See also: [Translation Glossary](translation-glossary.md), [Internationalization](internationalization.md), [Manual UI Verification](manual-ui-verification.md), and [Verification](verification.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
