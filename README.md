# 🗂️ Cartapacio

**A calm, personal desktop wiki for your Markdown pages.** ✨

![Cartapacio personal desktop wiki showing a rendered Markdown page with the page sidebar and Contents panel](docs/assets/readme-screenshot.png)

Cartapacio is a personal desktop wiki that turns an ordinary folder into a thoughtful place for your Markdown pages. Connect pages with relative links, explore backlinks and related pages, search everything locally, and shape your own system — while your knowledge stays in plain UTF-8 Markdown files with no database, no manifest, and no lock-in, wrapped in a quiet GNOME HIG / Adwaita-inspired interface built with Electron, Vue 3, and TypeScript.

> [!TIP]
> **Your personal wiki is just a folder.** Read, sync, version, and edit it with any tool you already use.

## ✨ Why Cartapacio?

- 📖 **Read first, edit when ready.** Pages render as calm, readable documents with line-length-aware typography, light/dark and high-contrast support, and a focused raw-Markdown editor with explicit saving.
- 🔗 **A wiki connected by links.** Organize nested pages and bundles of assets in a plain sidebar, connect them with relative links, inspect backlinks and related pages in Properties, and search titles and bodies with `Ctrl+F`.
- 📦 **Everything is a page.** Journal entries, projects, ideas, and assets all live in the same portable folder structure — no proprietary workspace or database to manage.
- 🔒 **Kind to your files.** Atomic permission-preserving saves, Trash with exact-byte restore, crash recovery, conflict handling, and a local XDG state directory keep your notebooks portable and safe.
- 🧘 **Quietly powerful.** Capture ideas with Productivity, track Markdown tasks where you need them, switch the interface between English, Spanish, French, German, Brazilian Portuguese, and Italian, and automate workflows through the local stdio MCP server.

## 🌟 Highlights

- 📝 Plain-folder Markdown wiki pages with YAML front matter, nested pages, bundles, assets, links, tags, journal entries, search, tasks, Trash/undo, and crash recovery.
- 🛡️ Sandboxed Electron renderer and typed preload IPC around a pure, isomorphic TypeScript core; no local HTTP loopback server and no third-party plugin runtime.
- 🧮 Offline Read-view capabilities: GitHub-style tables, table of contents, bundled KaTeX math, Mermaid diagrams, and page information in Properties.
- 🐙 GitHub Markdown plugin with alerts, footnotes, strikethrough, autolink literals, sanitized safe HTML, and bundled offline emoji shortcodes.
- 📅 Default-enabled Journal, Productivity, and GitHub Markdown plugins, with optional notebook-scoped Tasks Explorer and global Breadcrumbs.
- 🌍 Complete translations for Spanish, French, German, Brazilian Portuguese, and Italian alongside English, with locale-aware dates/calendar/file sizes and localized installer output.
- 🤖 Local stdio MCP server (`cartapacio-mcp`) for authorized notebooks with CRUD/search/task/resource/Trash/config tools, resources, prompts, and a generated OpenMCP 1.0.0 description (`openmcp.json`); no HTTP loopback server or network access.
- 📦 Ubuntu 26.04 release tarballs, Debian packages, downloadable Fedora-compatible RPM packages, and direct-download macOS arm64/x64 and Windows x64 ZIPs with checksums, Electron fuses, AppArmor/setuid sandbox handling, and checksum-verified user-local installer/updaters. macOS releases are ad-hoc signed (not notarized) with `install/install-macos.sh`; Windows releases are unsigned with `install/install-windows.ps1`; browser and Android degraded adapters are conditional post-1.0 work.

## Quick start

### ⚡ One-line installer

Install the latest Linux release with one command:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash
```

or with `curl`:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash
```

On Ubuntu systems that restrict unprivileged user namespaces, the installer prompts for administrator permission through `sudo` to install a per-user AppArmor sandbox profile for the installed app; if the profile cannot be installed it prints a warning and you can install the `.deb` package instead.

### 🍎 macOS installer

On macOS (arm64 or x64), install the ad-hoc signed release from GitHub with one bash command:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash
```

or with `wget`:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash
```

Pass `--version VERSION`, `--prefix DIR`, or `--no-modify-path` after `bash -s --`. The installer verifies the ZIP checksum and ad-hoc code signature, prints a notice that the build is not notarized, installs `Cartapacio.app` and `cartapacio-mcp` under `~/Applications` by default, and preserves notebooks, preferences, state, and Trash on update or same-version repair. If macOS warns about an unidentified developer, allow the app in **System Settings → Privacy & Security → Open Anyway** or run `xattr -dr com.apple.quarantine ~/Applications/Cartapacio.app`. There is no Mac App Store or DMG distribution.

### 🪟 Windows installer

On Windows x64, install the unsigned release from PowerShell with one command:

```powershell
irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1 | iex
```

Pass `-Version`, `-InstallDir`, `-DesktopShortcut`, or `-Uninstall` (or set `CARTAPACIO_VERSION` / `CARTAPACIO_INSTALL_DIR`). The installer verifies the ZIP checksum and archive layout, prints a notice that the build is unsigned, installs under `%LOCALAPPDATA%\Programs\Cartapacio` without administrator rights, creates Start Menu and optional Desktop shortcuts plus an Explorer folder context menu, preserves notebooks, preferences, state, and Trash on update or same-version repair, and removes only application artifacts on uninstall. If Windows SmartScreen warns about an unknown publisher, choose **More info → Run anyway**. There is no Microsoft Store, MSIX, or NSIS distribution.

### 📦 Debian package

Alternatively install the Ubuntu 26.04 Debian package for `amd64` or `arm64`:

```bash
sudo apt install ./cartapacio_<version>_amd64.deb
```

### 🐧 RPM package

On Fedora and other RPM-based distributions, download the matching `.rpm` and `.sha256` from GitHub Releases, verify the checksum, and install the local package without adding a repository:

```bash
sudo dnf install ./cartapacio-<version>-1.x86_64.rpm
```

### 🔄 Updating and options

Rerunning the install command updates or repairs the user-local installation while preserving notebooks, preferences, and state; the macOS and Windows installer updates preserve notebooks, preferences, state, and Trash as well. Installer options include Linux/macOS `--version VERSION`, `--prefix DIR`, and `--no-modify-path`, and Windows `-Version`, `-InstallDir`, `-DesktopShortcut`, and `-Uninstall`. For an unstable development build from `main`, explicitly opt in with Linux/macOS `--dev` or Windows `-Dev`; development builds are used at your own risk and cannot be combined with a pinned version. See [Installation](docs/installation.md) for release layout, `.deb`/`.rpm` upgrade and removal commands, macOS/Windows build approval notes, runtime dependencies, localized installer output, and CI dry-run Debian/RPM/macOS/Windows artifact instructions.

## 🗂️ A personal wiki is just a folder

```text
My Wiki/
├── Welcome.md
├── Projects.md
├── Projects/
│   └── Plan.md
└── Reading list.md
```

| You keep…          | Cartapacio gives you…                                                        |
| ------------------ | ---------------------------------------------------------------------------- |
| 📄 A `.md` file    | A page with title, tags, timestamps, and rendered Markdown                   |
| 📁 A folder        | A nested section of pages you can browse in the sidebar                      |
| 🔗 A relative link | One-click navigation plus backlinks, related pages, and notebook-wide search |

Open the folder as your personal desktop wiki, or edit the same files in your favorite editor, sync them with Git, or copy them to another machine. The files remain readable Markdown before, during, and after Cartapacio.

## 🧩 How it works

```mermaid
flowchart LR
  Folder["📁 Markdown folder<br/>pages, links, and assets"] <-->|"atomic reads and writes"| Core["🧠 Shared TypeScript core<br/>parse, links, search, index"]
  Core <-->|"ports and typed IPC"| Host["🛡️ Electron host<br/>filesystem, watcher, security"]
  Host <-->|"preload bridge"| UI["🗂️ Vue desktop UI<br/>Read, Edit, Resources, Tasks"]
```

Everything runs locally: your folder is the source of truth, and Cartapacio is a thoughtful desktop layer on top. There is no cloud account, no database, and no network fetch for content or assets. The **shared TypeScript core** (`src/core/`) is _isomorphic_: it has no Node, Electron, Vue, or DOM dependencies, so the desktop app, renderer, and headless MCP server reuse the same rules for Markdown, links, search, and configuration.

## 🛠️ Development

```bash
npm ci
npm run dev          # Electron + Vue dev shell
bash scripts/verify/verify.sh
```

The isomorphic core lives in `src/core/`, the Electron host in `src/electron/`, and the sandboxed Vue renderer in `src/renderer/`. The local MCP server lives in `src/mcp/` (Node.js 22+ required); `npm run mcp -- --notebook /path/to/notebook` starts it over stdio.

## 🧭 Explore the documentation

| I want to…                             | Start here                                                     |
| -------------------------------------- | -------------------------------------------------------------- |
| 🚀 Install or upgrade Cartapacio       | [Installation](docs/installation.md)                           |
| 🧑‍💻 Learn everyday workflows            | [User Guide](docs/user-guide.md)                               |
| 📚 Browse the full docs like a wiki    | [Cartapacio Documentation notebook](docs/home.md)              |
| 🛠️ Understand the codebase and tooling | [development guide](docs/development.md)                       |
| 🤖 Connect an MCP client               | [MCP Server and OpenMCP guide](docs/development/mcp-server.md) |
| 🧭 Set up DeepSeek Harness for MCP     | [MCP Server and DeepSeek Harness](docs/user-guide/mcp.md)      |
| 🧭 Read architecture decisions         | [platform decisions](docs/development/platform-spikes.md)      |
| 📜 Check release history               | [changelog](CHANGELOG.md)                                      |
| ⚖️ Read the license                    | [MIT License](LICENSE)                                         |

## 📄 License

Cartapacio is released under the [MIT License](LICENSE). Copyright © 2026 Cartapacio Contributors.
