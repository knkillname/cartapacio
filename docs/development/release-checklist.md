---
mime: application/x-cartapacio-note
title: Release Checklist
created: 2026-12-19T14:20:00+00:00
updated: 2026-12-27T01:30:00+00:00
tags:
  - documentation
  - development
---

# Release Checklist

Use this checklist before tagging a Cartapacio release. Complete each step in order and record the verification evidence in the release notes or this page.

1. **Land and archive planned changes.** Confirm every planned OpenSpec change is implemented, reviewed, and archived, including release housekeeping changes such as the archived `add-zim-color-themes` change. Run `openspec validate --all --strict`.
2. **Update version and changelog.** Set the matching version in `package.json`, move `[Unreleased]` entries into a dated `## [x.y.z] - YYYY-MM-DD` section in `CHANGELOG.md`, add or refresh the comparison link for that version, and keep the `[Unreleased]` comparison link. Run `bash scripts/check-release-metadata.sh vX.Y.Z`.
3. **Freeze strings and refresh catalogs.** Before a 1.0 release, stop changing translatable source strings. Run `node scripts/i18n.mjs extract`, update every shipped `.po` catalog under `po/` for `es`, `fr`, `de`, `pt_BR`, and `it` without fuzzy or untranslated entries, and run `bash scripts/i18n.sh check` plus the i18n Vitest suites.
4. **Run strict automated verification.** Run `bash scripts/verify.sh` (or the individual commands in [Verification](verification.md)): formatting, ESLint, vue-tsc typecheck, source line limits, Vitest unit/component/electron/packaging tests, build, warning-free TypeDoc, strict OpenSpec validation, and catalog validation. The large-notebook stress test logs its scan/tasks/flatten/search timing baseline; record it in the release notes.
5. **Complete manual UI verification.** Follow [Manual UI Verification](manual-ui-verification.md) on a host Ubuntu 26.04 GNOME desktop with the real compositor, including undo/recovery/conflict dialogs, Trash and recent pickers, search, launch paths, large-notebook spinner, and all modified interactive surfaces. Record the date, host/desktop, and results. If the development container is headless, explicitly record that the host manual check remains required before announcement.
6. **Complete per-locale verification.** Follow [Locale Verification](locale-verification.md) for every shipped locale, checking translated desktop metadata, installer output, runtime catalogs, and layouts. If a host locale is unavailable, record the missing locale and host limitation and complete it on a suitable host before announcement.
7. **Smoke-check release assets.** After the tag release workflow succeeds, verify the tag version guard and quality gate, verify both tarballs and both Debian packages (`cartapacio_<version>_amd64.deb` and `cartapacio_<version>_arm64.deb`) with their `.sha256` files and locale assets (built by `scripts/package-release.sh` and `scripts/build-deb.sh`), inspect the `.deb` with `dpkg-deb --info` and `dpkg-deb --contents`, and smoke-test the one-line installer and package installation/removal on Ubuntu 26.04.
8. **Publish and verify.** Confirm the GitHub Release lists every expected asset and checksum, download links work, release notes match `CHANGELOG.md`, and post-release installation, upgrade, and removal checks leave user notebooks, preferences, state, and Trash untouched.

## 1.0.0 verification record

- **Automated verification (2026-12-27):** strict formatting, ESLint, vue-tsc, source line limits, Vitest unit/component/electron/packaging/docs-notebook tests, Electron/Vue production build, warning-free TypeDoc, OpenSpec strict validation, gettext catalog checks, Debian packaging fixture tests, large-notebook stress timing, and release metadata validation are run from the Ubuntu 26.04 development container; `.github/workflows/verify.yml` runs the same gate on pushes/pull requests and `release.yml` gates tag publication on it. Re-run `scripts/verify.sh` on the exact release commit before tagging.
- **Host manual UI verification:** pending host Ubuntu 26.04 GNOME compositor run; the headless development container cannot exercise host desktop focus, compositor, screen-reader, or launcher integration. Complete [Manual UI Verification](manual-ui-verification.md) on the host before announcement.
- **Per-locale verification:** automated catalogs for `es`, `fr`, `de`, `pt_BR`, and `it` are complete and validated by `scripts/i18n.sh check` and the i18n Vitest/tooling tests. Manual host-locale checks are unavailable in this container and must be recorded from a host with the required locales before announcement.
- **Release housekeeping:** completed OpenSpec changes, including `add-zim-color-themes`, are archived under `openspec/changes/archive/`; verify `openspec list` shows no unarchived completed changes before tagging. Release assets can be dry-run locally with fixture or real Electron dist paths via `scripts/package-release.sh` and verified with `sha256sum -c`, `dpkg-deb --info`, and `dpkg-deb --contents` before the tag workflow runs.

See also: [Verification](verification.md), [Manual UI Verification](manual-ui-verification.md), [Locale Verification](locale-verification.md), and [Internationalization](internationalization.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
