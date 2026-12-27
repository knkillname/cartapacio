---
mime: application/x-cartapacio-note
title: Release Checklist
created: 2026-12-19T14:20:00+00:00
updated: 2026-12-19T14:20:00+00:00
tags:
  - documentation
  - development
---

# Release Checklist

Use this checklist before tagging a Cartapacio release. Complete each step in order and record the verification evidence in the release notes or this page.

1. **Land and archive planned changes.** Confirm every planned OpenSpec change is implemented, reviewed, and archived, including release housekeeping changes such as the archived `add-zim-color-themes` change. Run `openspec validate --all --strict`.
2. **Update version and changelog.** Set the matching version in `Cargo.toml`, move `[Unreleased]` entries into a dated `## [x.y.z] - YYYY-MM-DD` section in `CHANGELOG.md`, add or refresh the comparison link for that version, and keep the `[Unreleased]` comparison link. Run `scripts/check-release-metadata.sh vX.Y.Z`.
3. **Freeze strings and refresh catalogs.** Before a 1.0 release, stop changing translatable source strings. Run `scripts/i18n.sh extract`, update every shipped `.po` catalog under `po/` for `es`, `fr`, `de`, `pt_BR`, and `it` without fuzzy or untranslated entries, and run `scripts/i18n.sh check` plus `cargo test --test i18n_catalog --test i18n_tooling`.
4. **Run strict automated verification.** Run `scripts/verify.sh` (or the individual commands in [Verification](verification.md)): formatting, strict Clippy, all tests, build, warning-free rustdoc, strict OpenSpec validation, and catalog validation. Also run `cargo test --test large_notebook -- --nocapture` and record its timing baseline.
5. **Complete manual UI verification.** Follow [Manual UI Verification](manual-ui-verification.md) on a host Ubuntu 26.04 GNOME desktop with the real compositor, including undo/recovery/conflict dialogs, Trash and recent pickers, search, launch paths, large-notebook spinner, and all modified interactive surfaces. Record the date, host/desktop, and results. If the development container is headless, explicitly record that the host manual check remains required before announcement.
6. **Complete per-locale verification.** Follow [Locale Verification](locale-verification.md) for every shipped locale, checking translated desktop metadata, installer output, runtime catalogs, and layouts. If a host locale is unavailable, record the missing locale and host limitation and complete it on a suitable host before announcement.
7. **Smoke-check release assets.** After the tag release workflow succeeds, verify the tag version guard and quality gate, verify both tarballs and both Debian packages (`cartapacio_<version>_amd64.deb` and `cartapacio_<version>_arm64.deb`) with their `.sha256` files and locale assets, inspect the `.deb` with `dpkg-deb --info` and `dpkg-deb --contents`, and smoke-test the one-line installer and package installation/removal on Ubuntu 26.04.
8. **Publish and verify.** Confirm the GitHub Release lists every expected asset and checksum, download links work, release notes match `CHANGELOG.md`, and post-release installation, upgrade, and removal checks leave user notebooks, preferences, state, and Trash untouched.

## 1.0.0 verification record

- **Automated verification (2026-12-19):** strict formatting, Clippy, unit/integration/doc tests, build, warning-free rustdoc, OpenSpec strict validation, gettext catalog checks, Debian packaging tests, large-notebook stress timing, and release metadata validation are run from the Ubuntu 26.04 development container. Re-run `scripts/verify.sh` on the exact release commit before tagging.
- **Host manual UI verification:** pending host Ubuntu 26.04 GNOME compositor run; the headless development container cannot exercise host desktop focus, compositor, screen-reader, or launcher integration. Complete [Manual UI Verification](manual-ui-verification.md) on the host before announcement.
- **Per-locale verification:** automated catalogs for `es`, `fr`, `de`, `pt_BR`, and `it` are complete and validated by `scripts/i18n.sh check` and `cargo test --test i18n_catalog`. Manual host-locale checks are unavailable in this container and must be recorded from a host with the required locales before announcement.
- **Release housekeeping:** completed OpenSpec changes, including `add-zim-color-themes`, are archived under `openspec/changes/archive/`; verify `openspec list` shows no unarchived completed changes before tagging.

See also: [Verification](verification.md), [Manual UI Verification](manual-ui-verification.md), [Locale Verification](locale-verification.md), and [Internationalization](internationalization.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
