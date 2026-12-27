# Proposal

## Why

Cartapacio notebooks are local, file-first Markdown, but external AI/automation clients cannot yet inspect or manipulate them through a standard tool interface. Adding an MCP server exposes the notebook operations already owned by the core and host adapters over local stdio, while an OpenMCP Description (OMD) makes that server discoverable and machine-describable under the OpenMCP 1.0.0 standard. This keeps automation local and offline, avoids a network or HTTP loopback service, and reuses the existing atomic storage, link-rewrite, Trash, and safety behavior.

## What Changes

- Add a Node CLI MCP server, `cartapacio-mcp`, speaking MCP JSON-RPC over stdio and requiring Node.js 22+ (the desktop Electron app remains independent of a system Node runtime).
- Add explicit repeatable notebook authorization (`--notebook <path>`); each server process exposes only the canonical roots passed at startup and rejects escaping, symlinked, or unauthorized paths.
- Expose full notebook CRUD through MCP tools: notebook/page listing and reading, tolerant search, create/update/rename/move/delete pages with optimistic concurrency and Trash-backed deletion, tags/properties, pending tasks/completion, journal opening/calendar, resource listing/add/rename/delete with inline data, Trash listing/restore/permanent deletion/empty with explicit confirmation, and format-preserving notebook configuration reads/updates. App-wide visual preferences are not exposed.
- Add MCP resources for notebook/page context URIs and MCP prompts for reviewing pending tasks, summarizing a page, and organizing a notebook.
- Introduce a shared pure-TypeScript MCP catalog in `src/core/mcp/` that defines tool/resource/prompt descriptors, input/output JSON Schemas, validation, and OpenMCP OMD generation; generate and validate `openmcp.json` against the OpenMCP 1.0.0 schema offline with drift checks in tests.
- Add a headless Node notebook runtime for MCP that reuses the isomorphic core and existing Node storage/platform/Trash/recovery adapters without Electron, mutating state only inside authorized notebooks and XDG app data.
- Package the `cartapacio-mcp` launcher in release tarballs and Debian packages and document how to configure MCP clients locally.

## Capabilities

### New Capabilities

- `mcp-server`: stdio MCP server CLI, authorized-root runtime, full CRUD tools, resources and prompts, optimistic concurrency, Trash/permanent-delete safeguards, and OpenMCP 1.0.0 description generation/validation.

### Modified Capabilities

- `release-installer`: release archives, checksums, installer layout, and documentation include the `cartapacio-mcp` CLI launcher alongside the desktop launcher and document its Node 22+ requirement without weakening desktop installation.
- `debian-packaging`: Debian packages install `/usr/bin/cartapacio-mcp` with the application bundle and declare the Node.js runtime dependency needed by that CLI.

## Impact

- New pure modules under `src/core/mcp/` and tests; new Node host under `src/mcp/`; MCP SDK dependency (`@modelcontextprotocol/sdk`) bundled into the CLI build.
- New build entry, `npm run mcp`, `bin`/launcher wiring, OpenMCP schema/description assets, and release workflow/package/installer updates.
- New documentation pages covering client configuration, tool/resource/prompt catalog, OpenMCP description generation, security root model, and limitations; documentation notebook validation and verification gate updates.
- No changes to note formats, notebook storage layout, existing GUI behavior, or the no-loopback/no-network runtime rule.
