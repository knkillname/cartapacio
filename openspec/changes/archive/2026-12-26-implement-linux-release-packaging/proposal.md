# Proposal

## Why

Cartapacio must ship reproducible Ubuntu 26.04 Electron releases (tarballs and Debian packages with checksums, localized assets, secure fuses/sandbox handling) and a checksum-verified user-local installer/updater matching the Electron bundle layout.

## What Changes

- Add release packaging scripts `scripts/package-release.sh` and `scripts/build-deb.sh` staging Electron app bundle/launcher/localized assets/licenses/compiled MO+JSON catalogs, fuses config, tar/checksum, Debian control/dependencies/postinst/AppArmor sandbox support, and fixture-friendly overrides.
- Update `install.sh` for the Electron bundle layout (atomic app bundle replacement, launcher, locale catalogs, checksum/localization/dependency/PATH/update/reinstall preservation); add localized install-bundle error message translations.
- Add fixture packaging/installer tests verifying archive/deb contents/checksums/metadata/fuses/AppArmor/install/update flows; update README and installation/platform docs.

No spec-level behavior changes (implements release-installer/readiness packaging requirements).
