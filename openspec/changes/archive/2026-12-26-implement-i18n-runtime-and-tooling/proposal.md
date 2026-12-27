# Proposal

## Why

Cartapacio ships complete gettext catalogs for five locales and requires complete-message translation, positional placeholders, locale plural rules, mnemonic allocation, and source-only catalog tooling. The TypeScript rewrite needs a pure shared i18n runtime plus extraction/validation/compile/desktop scripts for TS/Vue and shell sources.

## What Changes

- Implement the isomorphic i18n runtime: catalog lookup/fallback, positional printf-style formatting, gettext Plural-Forms evaluator, locale normalization, and mnemonic stripping/allocation for translated labels.
- Replace the simple i18n shell script with a Node tool supporting `check`, `extract`, `compile`, and `desktop`, validating catalog syntax/headers/completeness, source-only rules, POTFILES coverage, template freshness, `.mo`/JSON compilation into ignored output, and localized desktop generation.
- Add `POTFILES` for the TypeScript rewrite sources (installer and desktop template included) and tests for runtime and tooling behavior.

No spec-level behavior changes.
