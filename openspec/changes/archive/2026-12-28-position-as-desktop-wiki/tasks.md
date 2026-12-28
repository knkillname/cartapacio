# Tasks

## 1. Positioning, screenshot, and metadata

- [x] 1.1 Update `README.md` to lead with “personal desktop wiki” positioning (hero tagline, intro, folder section, screenshot alt text) while preserving required links, quick-start commands/flags, highlights, and license; update the README screenshot fixture copy and recapture `docs/assets/readme-screenshot.png` from the real app.
- [x] 1.2 Update public/developer copy and metadata: `docs/home.md`, `docs/installation.md`, `docs/user-guide.md`, `docs/development.md`, `docs/development/spec-parity.md`, `docs/development/translation-glossary.md`, `AGENTS.md`, `CHANGELOG.md`, `package.json`, `scripts/package-release.sh`, `packaging/debian/control.in`, and `packaging/io.github.cartapacio.Cartapacio.desktop.in`; refresh `updated` timestamps and keep relative links valid.
- [x] 1.3 Update desktop `Comment`/`Keywords` strings in `po/cartapacio.pot` and all five shipped catalogs with complete translations, then verify `scripts/i18n.sh check` and `node scripts/i18n.mjs extract`.
- [x] 1.4 Update README/desktop localization contract tests for the wiki positioning and verify focused docs, i18n, and packaging suites.

## 2. Refactor and verification

- [x] 2.1 Refactor changed wording/tests for consistency and clarity, keep files within line limits and TSDoc/module overview constraints, run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, then archive the change and commit it.
