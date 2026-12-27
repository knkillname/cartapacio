# Cartapacio

Cartapacio is a calm, local-first Markdown notebook with a GNOME HIG / Adwaita-inspired Electron + Vue interface. Your notebook is an ordinary folder of portable Markdown pages; there is no database, manifest, or network service, and no Rust backend.

## Quick start

Install the latest Linux release with one command:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

or with `curl`:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

Alternatively install the Ubuntu 26.04 Debian package for `amd64` or `arm64`:

```bash
sudo apt install ./cartapacio_<version>_amd64.deb
```

Rerunning the install command updates or repairs the user-local installation while preserving notebooks, preferences, and state. Installer options include `--version VERSION`, `--prefix DIR`, `--no-modify-path`, and `--no-install-deps`. See [Installation](docs/installation.md) for release layout, `.deb` upgrade/removal commands, runtime dependencies, and localized installer output.

## Development

```bash
npm ci
npm run dev          # Electron + Vue dev shell
bash scripts/verify.sh
```

The isomorphic core lives in `src/core/`, the Electron host in `src/electron/`, and the sandboxed Vue renderer in `src/renderer/`. See [Development](docs/development.md), the [changelog](CHANGELOG.md), and the [platform decisions](docs/development/platform-spikes.md).
