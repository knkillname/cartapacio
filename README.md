# Cartapacio

Cartapacio is a calm, local-first Markdown notebook with a GNOME HIG / Adwaita-inspired interface built with Electron, Vue 3, and TypeScript. Your notebook is an ordinary folder of portable Markdown pages; there is no database, manifest, network service, or separate native application backend.

## Highlights

- Plain-folder Markdown pages with YAML front matter, bundles, pages, assets, links, tags, journal entries, search, tasks, Trash/undo, and crash recovery.
- Sandboxed Electron renderer and typed preload IPC around a pure, isomorphic TypeScript core; no local HTTP loopback server and no third-party plugin runtime.
- Offline Read-view capabilities: GitHub-style tables, table of contents, bundled KaTeX math, Mermaid diagrams, and page information in Properties.
- Complete translations for Spanish, French, German, Brazilian Portuguese, and Italian alongside English, with locale-aware dates/calendar/file sizes and localized installer output.
- Local stdio MCP server (`cartapacio-mcp`) for authorized notebooks with CRUD/search/task/resource/Trash/config tools, resources, prompts, and a generated OpenMCP 1.0.0 description (`openmcp.json`); no HTTP loopback server or network access.
- Ubuntu 26.04 release tarballs and Debian packages with checksums, Electron fuses, AppArmor/setuid sandbox handling, and a checksum-verified user-local installer/updater. macOS runs the same codebase for development; browser and Android degraded adapters are conditional post-1.0 work.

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

The isomorphic core lives in `src/core/`, the Electron host in `src/electron/`, and the sandboxed Vue renderer in `src/renderer/`. The local MCP server lives in `src/mcp/` (Node.js 22+ required) and is described in the [MCP Server and OpenMCP guide](docs/development/mcp-server.md); `npm run mcp -- --notebook /path/to/notebook` starts it over stdio. See the [Cartapacio Documentation notebook](docs/home.md) (open `docs/` in Cartapacio or browse it on GitHub), the [development guide](docs/development.md), the [changelog](CHANGELOG.md), and the [platform decisions](docs/development/platform-spikes.md).

## License

Cartapacio is released under the [MIT License](LICENSE). Copyright © 2026 Cartapacio Contributors.
