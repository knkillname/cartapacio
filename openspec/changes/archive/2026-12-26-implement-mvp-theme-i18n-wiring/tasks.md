# Tasks

## 1. Theme and i18n wiring

- [x] 1.1 Extend Pinia appearance state, `applyThemeToDocument` polarity/system colors/Read background, appearance adapter optional colors, and App event wiring; add appearance/theme tests.
- [x] 1.2 Add core PO/JSON catalog parsing and locale preference helpers, host locale directory/catalog adapter with `CARTAPACIO_LOCALEDIR`, renderer boot catalog loading and localized shell/native strings, POTFILES update; add adapter/runtime/component tests.

## 2. Documentation update

- [x] 2.1 Record theme/appearance/i18n wiring in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify theme/locale helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
