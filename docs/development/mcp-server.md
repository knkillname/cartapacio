---
mime: application/x-cartapacio-note
title: MCP Server and OpenMCP
created: 2026-12-27T05:00:00+00:00
updated: 2026-12-28T20:49:08+00:00
tags:
  - documentation
  - development
---

# MCP Server and OpenMCP

Cartapacio ships a local Model Context Protocol (MCP) server, `cartapacio-mcp`, that exposes authorized notebooks to MCP clients over stdio. It reuses the isomorphic TypeScript core and Node storage adapters without Electron, HTTP loopback servers, or network access. The server's tools, resources, and prompts are also published as an OpenMCP 1.0.0 Description (`openmcp.json`) generated from the same catalog.

## Running and configuring clients

Build the app bundle and start the stdio server with one or more explicit roots (Node.js 22+ required):

```bash
npm run build
npm run mcp -- --notebook /home/me/Notes --notebook /home/me/Work
```

Installed release packages provide `cartapacio-mcp --notebook /path/to/notebook` with the same options (`--help`, `--version`, `--print-openmcp`). Typical local MCP client configuration references the command and authorized roots:

```json
{
  "mcp": {
    "cartapacio": {
      "type": "local",
      "command": ["cartapacio-mcp", "--notebook", "/home/me/Notes"]
    }
  }
}
```

The server speaks MCP JSON-RPC over stdin/stdout only; diagnostics go to stderr, no HTTP/WebSocket listener or network fetch is started, and only the explicitly passed roots are accessible. The desktop app does not require Node.js; only the optional MCP CLI checks for Node 22+. Tool mutations use atomic storage writes, page updates require the hash from `read_page`, resource adds accept inline text/base64 (never host paths), and permanent Trash deletion/empty requires `confirm: true`.

## Architecture

- `src/core/mcp/` is pure TypeScript: tool/resource/prompt descriptors, JSON Schemas, validation, and the deterministic OpenMCP description generator.
- `src/mcp/` is the Node host: CLI parsing, authorized-root resolution, stdio MCP transport, and dispatchers that call the headless notebook service.
- `openmcp.json` at the repository root is generated from the catalog and validated offline against the vendored OpenMCP 1.0.0 schema in `packaging/openmcp-v1.0.0.schema.json` with provenance in `packaging/openmcp-v1.0.0.NOTICE.md`.

## Headless runtime and root authorization

`NotebookService` keeps a map of active workspaces keyed by opaque workspace IDs. The desktop app retains one current GUI workspace and persists recents, last notebook, and last page in XDG state. The MCP runtime passes `persistGuiState: false`, opens multiple explicit roots without replacing previous ones, skips initial-page creation/restoration side effects, and never writes GUI recents or last-page state.

Roots are supplied explicitly with repeatable `--notebook <path>` arguments. The server resolves them to canonical existing non-hidden directories, rejects symlinks, non-directories, unreadable/missing paths, and duplicate roots, and assigns each an opaque workspace ID. Every tool/resource request must name an authorized workspace ID and a notebook-relative path; absolute paths, traversal, hidden segments, and symlink components are rejected before any filesystem operation. Applying MCP edits while the desktop app is open triggers the normal watcher refresh; dirty GUI edits still resolve through explicit save conflicts.

## Tools, resources, and prompts

The 29 tools are grouped by notebook workflow:

- **Discovery/read:** `list_notebooks`, `refresh_notebook`, `list_pages`, `read_page`, `search_pages`, `classify_link`.
- **Pages:** `create_page`, `update_page`, `rename_page`, `move_page`, `delete_page` (Trash-backed). `update_page` requires the `contentHash` from `read_page`; pass an empty hash only to materialize a pending draft, and stale hashes return a conflict without writing.
- **Metadata/tasks/journal/productivity:** `get_page_properties`, `set_page_tags`, `list_pending_tasks`, `complete_task`, `open_journal`, `journal_calendar`, `get_productivity_overview` (only for an active, validly configured notebook), `capture_productivity_item` (append one raw inbox bullet). Productivity tools require the plugin to be active for the notebook (enabled by default, disabled by explicit app preference or `[plugins] productivity = false`) and a complete valid `[productivity]` layout; disabled, unconfigured, invalid, or ignored layouts return structured errors without writing. No tool mutates classifications, schedules, projects, or completions inferred by an assistant.
- **Resources:** `list_resources`, `add_resource` (inline `text` or `base64` only; host paths are not accepted), `rename_resource`, `delete_resource`.
- **Trash/config:** `list_trash`, `restore_trash_entry`, `delete_trash_entry` and `empty_trash` (both require explicit `confirm: true`), `get_notebook_config`, `update_notebook_config`. Trash listing/deletion is limited to authorized roots; permanent operations reject missing/false confirmation, and config edits preserve comments, unknown keys, and unrelated formatting.

MCP resources use `cartapacio://<workspaceId>` for a notebook summary and `cartapacio://<workspaceId>/<notebook-relative-path>` for marker-valid pages, returning JSON containing metadata and the Markdown body. Prompts are `review_pending_tasks`, `summarize_page`, `organize_notebook`, and `review_productivity`; each accepts a `workspaceId`, relevant `path` where needed, and an optional `language` argument, and produces complete instructions that reference the tools/resources and respect the requested language. `review_productivity` asks the assistant to read the overview and propose classifications without silently changing notes.

## Regenerating and validating OpenMCP

Rebuild the CLI and regenerate the description after changing a tool, resource, prompt, or schema:

```bash
npm run openmcp:generate
npm run verify
```

The offline tests compare `openmcp.json` with the shared catalog and validate the document against the OpenMCP 1.0.0 schema.

## Limitations

- The CLI targets Node.js 22+ on Ubuntu 26.04 and macOS development hosts; the Electron desktop app remains independent of a system Node runtime.
- Only stdio transport is implemented. There is no HTTP/WebSocket/remote transport, authentication server, or network access.
- App-wide visual preferences (theme and global plugin switches) are not exposed over MCP; global preferences are not modified by any tool. Productivity activation is resolved read-only from app preferences plus notebook overrides, and productivity review progress is app-local desktop state not written by MCP.
- Trash operations are scoped to authorized roots; permanently deleting other notebooks' Trash entries or emptying it app-wide is intentionally unavailable to MCP clients.

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
