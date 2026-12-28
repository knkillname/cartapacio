# Design

## Context

`README.md` is validated by repository documentation tests for required links, install commands, screenshot presence, and absence of legacy guidance. It currently has good prose and a real screenshot but lacks visual navigation aids and lightweight diagrams that help readers understand the product quickly.

## Goals / Non-Goals

**Goals:**

- Make the README scannable with tasteful emoji section markers and bullet icons.
- Add didactic resources: a “Start here” documentation map table, a table mapping plain folders/Markdown files to wiki concepts, a GitHub `[!TIP]` callout, and a compact Mermaid flow diagram of the local-first architecture.
- Preserve all required contracts: `## Quick start` section with exact install commands and flags, required documentation/changelog/license links, screenshot alt text/path, personal desktop wiki positioning, and no forbidden legacy terminology.

**Non-Goals:**

- Adding remote badge images or network-hosted assets.
- Changing docs notebook pages, application code, metadata, or translations.
- Turning the README into a full manual; detailed guidance stays in `docs/`.

## Decisions

### Emoji and structure

Use a small consistent emoji vocabulary: 🗂️ for the wiki/folder identity, ✨/🌟 for benefits/highlights, 🚀/⚡/📦 for installation, 🧩 for architecture, 🛠️ for development, 🧭 for the documentation map, and 📄 for license. Keep heading text recognizable and preserve `## Quick start` prefix compatibility with the installer test regex.

### Didactic resources

- **Documentation map table:** rows with emoji, goal, and exact links (`[Installation](docs/installation.md)`, `[User Guide](docs/user-guide.md)`, `[Cartapacio Documentation notebook](docs/home.md)`, `[development guide](docs/development.md)`, `[MCP Server and OpenMCP guide](docs/development/mcp-server.md)`, `[platform decisions](docs/development/platform-spikes.md)`, `[changelog](CHANGELOG.md)`, `[MIT License](LICENSE)`).
- **Folder-to-wiki table:** three short rows explaining that a `.md` file becomes a page, a folder becomes a nested section, and a relative link connects pages with backlinks/search.
- **Mermaid architecture flow:** shows Markdown folder ↔ isomorphic core ↔ Electron host ↔ Vue UI, reinforcing local-first/no-database messaging.
- **GitHub alert:** `> [!TIP]` callout highlights that the personal wiki is just a folder and can be edited/synced/versioned externally.

### Diagram

```mermaid
classDiagram
  class ReadmeExperience {
    +emojiHeadings()
    +documentationMap()
    +conceptTable()
    +tipCallout()
    +architectureFlow()
  }
  class ExistingContracts {
    +quickStartCommands()
    +requiredLinks()
    +screenshotAsset()
    +personalDesktopWikiPositioning()
  }
  ReadmeExperience --> ExistingContracts : preserves
  ExistingContracts --> Tests : validated by contract tests
```

The design follows **SOLID** by separating visual navigation, conceptual explanation, and architecture overview; **DRY** by linking to existing docs rather than duplicating manuals; and **KISS** by using native Markdown tables, emojis, alerts, and Mermaid that render on GitHub without extra assets.

## Risks / Trade-offs

- [Emoji overuse could reduce readability/professional tone] → Limit emojis to headings and leading bullet/table icons; keep prose plain and concise.
- [Mermaid or new headings could break contract tests] → Update README tests for the expected didactic structure and run full documentation/verification suites.
- [New links could be broken] → Use only existing repository docs pages and verify with `tests/docs.test.ts`.
