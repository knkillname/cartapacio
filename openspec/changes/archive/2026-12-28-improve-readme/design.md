# Design

## Context

`README.md` is the repository landing page validated by `tests/docs.test.ts` and `tests/docs-scenarios-project-documentation.test.ts`. It must remain concise, keep specific documentation links and one-line installer commands, and avoid external network assets. A local screenshot captured from the real Electron app gives readers an immediate visual reference without inventing UI or relying on remote images.

## Goals / Non-Goals

**Goals:**

- Show a real, readable screenshot of Cartapacio in Read view.
- Make the README easier to scan with clear sections, short paragraphs, feature bullets/table, and quick-start commands.
- Preserve every required link, installer command, flag, architecture statement, changelog, and license contract enforced by tests.

**Non-Goals:**

- Changing application code, packaged assets, or user-facing behavior.
- Adding remote badges or network-hosted images.
- Rewriting the documentation notebook pages under `docs/` beyond the screenshot asset.

## Decisions

### Real screenshot asset

Capture the running Electron app under Xvfb with a documented fixture notebook containing a welcoming page, nested pages, a task list, a table, a code block, and a small Mermaid diagram. Save the PNG at `docs/assets/readme-screenshot.png` and reference it from the README with descriptive alt text. The asset is local, reproducible from the app, and does not alter app packaging.

Alternative considered: generating a mock illustration with an image tool. Rejected because a real app screenshot is more trustworthy and verifiable.

### README structure

Use a short hero block: H1, one-sentence value proposition, screenshot, then concise sections:

1. **Why Cartapacio?** — plain-folder notebook, calm GNOME-inspired experience, offline-first and local.
2. **Highlights** — scannable bullets or compact table covering pages/links/search/tasks/TOC, capabilities, productivity/journal, security/local MCP, translations, and Ubuntu releases.
3. **Quick start** — keep both one-line installer commands, Debian package path, update-preservation note, options, and `[Installation](docs/installation.md)`.
4. **A notebook is just a folder** — small example folder tree and Markdown front-matter snippet to make local-first concrete.
5. **Development and documentation** — preserve required links to the documentation notebook, development guide, MCP guide, changelog, platform decisions, and license.

Keep heading text and required link labels exactly compatible with existing tests (`## Quick start`, `[Cartapacio Documentation notebook](docs/home.md)`, etc.).

### Diagram

```mermaid
classDiagram
  class ReadmeLanding {
    +hero()
    +screenshot()
    +highlights()
    +quickStart()
    +folderExample()
    +documentationLinks()
  }
  class ScreenshotCapture {
    +launchElectronFixture()
    +waitForReadView()
    +capturePng()
  }
  class DocsContractTests {
    +requiredLinks()
    +installCommands()
    +assetExists()
    +noLegacyGuidance()
  }
  ReadmeLanding --> ScreenshotCapture : embeds local PNG
  ReadmeLanding --> DocsContractTests : validated by
  ScreenshotCapture --> DocsContractTests : asset path checked
```

The design follows **SOLID** by keeping screenshot capture separate from README content; **DRY** by linking to the existing documentation notebook instead of duplicating long guides; and **KISS** by using one local image asset and concise Markdown sections.

## Risks / Trade-offs

- [Screenshot may look cluttered or unreadable at GitHub width] → Use a clean fixture, capture at a standard desktop viewport, check the result, and include descriptive alt text.
- [README changes could break documentation tests] → Preserve required links/commands and run `tests/docs.test.ts`, project/install documentation tests, and full verification.
- [Image file adds size to repository] → Use a single optimized PNG at documentation-friendly resolution (~1200px wide).
