# Cartapacio

**A calm, personal desktop wiki for your Markdown pages.**

![Cartapacio personal desktop wiki showing a rendered Markdown page with the page sidebar and Contents panel](docs/assets/readme-screenshot.png)

Cartapacio is a personal desktop wiki that turns an ordinary folder into a thoughtful place for your Markdown pages. Connect pages with relative links, explore backlinks and related pages, search everything locally, and shape your own system — while your knowledge stays in plain UTF-8 Markdown files with no database, no manifest, and no lock-in, wrapped in a quiet GNOME HIG / Adwaita-inspired interface built with Electron, Vue 3, and TypeScript.

> **Your personal wiki is just a folder.** Read, sync, version, and edit it with any tool you already use.

## Why Cartapacio?

- **Read first, edit when ready.** Pages render as calm, readable documents with line-length-aware typography, light/dark and high-contrast support, and a focused raw-Markdown editor with explicit saving.
- **A wiki connected by links.** Organize nested pages and bundles of assets in a plain sidebar, connect them with relative links, inspect backlinks and related pages in Properties, and search titles and bodies with `Ctrl+F`.
- **Offline, but capable.** GitHub-style tables, a collapsible Contents panel, bundled KaTeX math, Mermaid diagrams, page information, Journal, and Productivity work entirely on your machine — no network fetches for content or assets.
- **Kind to your files.** Atomic permission-preserving saves, Trash with exact-byte restore, crash recovery, conflict handling, and a local XDG state directory keep your notebooks portable and safe.
- **Quietly powerful.** Capture ideas with Productivity, track Markdown tasks where you need them, switch the interface between English, Spanish, French, German, Brazilian Portuguese, and Italian, and automate workflows through the local stdio MCP server.

## Highlights

- Plain-folder Markdown wiki pages with YAML front matter, nested pages, bundles, assets, links, tags, journal entries, search, tasks, Trash/undo, and crash recovery.
- Sandboxed Electron renderer and typed preload IPC around a pure, isomorphic TypeScript core; no local HTTP loopback server and no third-party plugin runtime.
- Offline Read-view capabilities: GitHub-style tables, table of contents, bundled KaTeX math, Mermaid diagrams, and page information in Properties.
- Default-enabled Journal and Productivity plugins, with optional notebook-scoped Tasks Explorer and global Breadcrumbs.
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

Rerunning the install command updates or repairs the user-local installation while preserving notebooks, preferences, and state. Installer options include `--version VERSION`, `--prefix DIR`, and `--no-modify-path`. See [Installation](docs/installation.md) for release layout, `.deb` upgrade/removal commands, runtime dependencies, and localized installer output.

## A personal wiki is just a folder

```text
My Wiki/
├── Welcome.md
├── Projects.md
├── Projects/
│   └── Plan.md
└── Reading list.md
```

Open the folder as your personal desktop wiki, or edit the same files in your favorite editor, sync them with Git, or copy them to another machine. The files remain readable Markdown before, during, and after Cartapacio.

## Development

```bash
npm ci
npm run dev          # Electron + Vue dev shell
bash scripts/verify.sh
```

The isomorphic core lives in `src/core/`, the Electron host in `src/electron/`, and the sandboxed Vue renderer in `src/renderer/`. The local MCP server lives in `src/mcp/` (Node.js 22+ required) and is described in the [MCP Server and OpenMCP guide](docs/development/mcp-server.md); `npm run mcp -- --notebook /path/to/notebook` starts it over stdio. See the [Cartapacio Documentation notebook](docs/home.md) (open `docs/` in Cartapacio or browse it on GitHub), the [development guide](docs/development.md), the [changelog](CHANGELOG.md), and the [platform decisions](docs/development/platform-spikes.md).

## License

Cartapacio is released under the [MIT License](LICENSE). Copyright © 2026 Cartapacio Contributors.
