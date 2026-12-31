---
mime: application/x-cartapacio-note
title: MCP Server and DeepSeek Harness
created: 2026-12-30T00:00:00+00:00
updated: 2026-12-30T00:00:00+00:00
tags:
  - documentation
  - user-guide
---

# MCP Server and DeepSeek Harness

Cartapacio ships a local stdio Model Context Protocol (MCP) server named `cartapacio-mcp`. It exposes explicitly authorized folder and `.zip` notebooks to MCP clients such as DeepSeek Harness (DSH) so an assistant can list, read, search, and edit pages, manage tasks, resources, Trash, and notebook configuration, and capture productivity inbox items. The server reuses Cartapacio's local notebook rules and never starts an HTTP server or fetches remote content.

## Prerequisites

- Node.js 22 or newer on the machine that runs `cartapacio-mcp` (the desktop Cartapacio app itself does not need Node.js).
- `cartapacio-mcp` installed by a Cartapacio release package or launcher, or run from a development checkout with `npm run mcp -- --notebook <path>`.
- One or more notebook roots to authorize explicitly: canonical non-hidden folders or valid `.zip` notebook files. MCP never reads desktop recents or opens notebooks you did not pass with `--notebook`.

## One-command DeepSeek Harness setup

From a terminal where `cartapacio-mcp` is available, run:

```bash
cartapacio-mcp --init dsh --notebook /path/to/Notebook
```

Authorize more notebooks by repeating `--notebook`:

```bash
cartapacio-mcp --init dsh \
  --notebook /path/to/Notes \
  --notebook /path/to/Travel.zip
```

`--init dsh` discovers existing DeepSeek Harness profiles and updates each `cordis.patch.yml` with a single `mcp-server-cartapacio` row using `@deepseek-ai/dsh-mcp-manager/server` and `serverName: cartapacio`. It exits without starting the MCP server, preserves comments and unrelated patch entries, validates the notebook roots first, and is safe to rerun after changing the notebook list. It never opens workspaces, takes archive locks, or edits notebook files.

How targets are handled:

- **Native DSH**: reads `$DSH_HOME/profiles/*/cordis.patch.yml` when `DSH_HOME` is set, otherwise `~/.dsh/profiles/*/cordis.patch.yml`. The generated row launches the current Node.js runtime and bundled MCP entry directly with the canonical `--notebook` paths.
- **Linux Flatpak desktop DSH**: also detects `~/.var/app/com.deepseek.harness/data/dsh/profiles/*/cordis.patch.yml`. Because the Flatpak sandbox cannot see host Node.js or arbitrary host folders, initialization copies the MCP bundle entry and its relative chunk modules into the Flatpak-visible DSH data directory, launches it through DSH's bundled runtime, and grants `com.deepseek.harness` user filesystem access only to the requested notebook roots. If DSH Flatpak is installed but has never been opened, initialization also creates the desktop profile patch so the command works before the first launch; DSH fills in the rest of its profile on startup. **Restart DeepSeek Harness only if it was already running**, otherwise start it normally.

After initialization, start a new DeepSeek Harness session to load the Cartapacio tools. DSH exposes them with the server-qualified names `mcp__cartapacio__<tool>`, such as `mcp__cartapacio__list_notebooks`.

## One prompt for DeepSeek Harness

If you prefer to let the DeepSeek Harness agent configure the connection, paste this prompt into a DSH session after replacing the placeholder with your absolute notebook path:

```text
Connect Cartapacio's local MCP server (`cartapacio-mcp`) to the active DeepSeek Harness profile for the notebook at `<ABSOLUTE_NOTEBOOK_PATH>`.

1. Prefer the host command `cartapacio-mcp --init dsh --notebook "<ABSOLUTE_NOTEBOOK_PATH>"`, show its summary, and verify the generated `mcp-server-cartapacio` row in the profile's `cordis.patch.yml`.
2. If the host command is unavailable (for example inside the Flatpak sandbox), inspect the active profile's `cordis.patch.yml`, preserve comments and unrelated patch entries, and add or update one `mcp-server-cartapacio` row using `@deepseek-ai/dsh-mcp-manager/server`, `serverName: cartapacio`, `transport: stdio`, and the absolute `cartapacio-mcp` command with `args: ["--notebook", "<ABSOLUTE_NOTEBOOK_PATH>"]` (or the DSH Flatpak runtime equivalent). Do not grant broad filesystem access.
3. Do not edit any notebook pages, do not add network MCP servers, and do not change other MCP servers. Tell me which profile file changed and whether I must restart DeepSeek Harness or only start a new session.
```

DSH agents with a workspace-write permission preset may ask for approval before editing the profile patch outside the workspace; review the command or file change, then allow it.

## Manual configuration fallback

If you configure DeepSeek Harness by hand, edit the active profile's `cordis.patch.yml` (for example `~/.dsh/profiles/web/cordis.patch.yml`) and keep unrelated entries and comments intact:

```yaml
- insert:
    - id: mcp-server-cartapacio
      name: '@deepseek-ai/dsh-mcp-manager/server'
      config:
        serverName: cartapacio
        transport: stdio
        command: /home/me/.local/bin/cartapacio-mcp
        args:
          - --notebook
          - /home/me/Notes
```

Use an absolute launcher path when DeepSeek Harness does not inherit your interactive shell `PATH`. Native profiles start the server on the host; Flatpak desktop profiles need the bundle copy and narrow Flatpak permission setup that `--init dsh` performs automatically.

Other stdio MCP clients use the same command and arguments with their own JSON configuration keys (for example `mcpServers`):

```json
{
  "mcpServers": {
    "cartapacio": {
      "command": "/home/me/.local/bin/cartapacio-mcp",
      "args": ["--notebook", "/home/me/Notes", "--notebook", "/home/me/Travel.zip"]
    }
  }
}
```

You can inspect the server or start it manually:

```bash
cartapacio-mcp --notebook /path/to/Notes
cartapacio-mcp --print-openmcp
```

## Tools, resources, and prompts

Tools are grouped by workflow. Every call names a `workspaceId` returned by `list_notebooks` unless noted; notebook-relative page paths are passed without a leading slash (for example `Projects/Plan`).

| Workflow | Tools | Notes |
| --- | --- | --- |
| Discovery and reading | `list_notebooks`, `refresh_notebook`, `list_pages`, `read_page`, `search_pages`, `classify_link` | Start with `list_notebooks`; `read_page` returns the Markdown body, metadata, tags, and `contentHash`. |
| Page editing | `create_page`, `update_page`, `rename_page`, `move_page`, `delete_page` | `create_page` accepts `title`, optional `parentPath`, and optional `body`. `update_page` requires the `expectedHash` from `read_page` (or a previous update); a stale hash fails with a conflict instead of overwriting. |
| Metadata, tasks, journal, and productivity | `get_page_properties`, `set_page_tags`, `list_pending_tasks`, `complete_task`, `open_journal`, `journal_calendar`, `get_productivity_overview`, `capture_productivity_item` | `complete_task` uses the exact `notePath`, `markerStart`, and `markerEnd` returned by `list_pending_tasks`. `capture_productivity_item` appends one raw inbox bullet and never classifies items automatically. |
| Resources | `list_resources`, `add_resource`, `rename_resource`, `delete_resource` | `add_resource` accepts inline `text` or base64 data only; host file paths are rejected. |
| Trash | `list_trash`, `restore_trash_entry`, `delete_trash_entry`, `empty_trash` | Requires the notebook's active `trash` plugin. Permanent operations require `confirm: true`. |
| Configuration | `get_notebook_config`, `update_notebook_config` | Config edits preserve comments, unknown keys, and unrelated formatting. |

The server also publishes two MCP resources: `cartapacio://{workspaceId}` for a notebook summary and `cartapacio://{workspaceId}/{path}` for marker-valid page Markdown and metadata. Clients that support MCP prompts can invoke `review_pending_tasks`, `summarize_page`, `organize_notebook`, and `review_productivity` with a `workspaceId` (plus `path` for `summarize_page` and an optional `language`). DeepSeek Harness currently exposes the tools directly rather than MCP prompt templates, so ask for the workflow in chat and the agent uses the corresponding tools.

### Example workflows

- **Read and update safely:** ask "List my Cartapacio notebooks, find the page named Welcome, and append a summary bullet." The agent calls `list_notebooks`, `list_pages`, `read_page` to get `contentHash`, and `update_page` with `expectedHash`. If another process or the desktop app changed the page after the read, the update returns a conflict and the file stays intact; re-read and retry.
- **Search:** ask "Search the Notebook notebook for 'release checklist' and summarize the top matches." The agent calls `search_pages` with `workspaceId` and `query` and reads promising pages with `read_page`.
- **Tasks:** ask "Show pending tasks in Notes and complete the one about renewing the passport." The agent calls `list_pending_tasks`, then `complete_task` with the returned `notePath`, `markerStart`, and `markerEnd`.
- **Productivity capture:** ask "Capture 'call the dentist tomorrow' in my productivity inbox." The agent calls `capture_productivity_item` with `workspaceId` and `text`; it appends one raw inbox bullet and leaves classification to you.
- **Trash safety:** `delete_page` and `delete_resource` persist a restorable Trash entry when the notebook's `trash` plugin is active. Permanent deletion through `delete_trash_entry` or `empty_trash` requires `confirm: true`; without it the call is rejected without changing anything.

## Notebook roots, locking, and conflicts

- Folder and `.zip` books behave the same for all tools. Folder roots reject hidden segments, traversal, absolute paths, and symlink components; archive roots use the shared archive safety rules.
- Each authorized root receives an opaque `workspaceId` for the life of the server process. Passing the same canonical root twice fails startup.
- Folder notebooks can be edited while the desktop app is open; the desktop watcher refreshes after MCP edits. Pages edited in the desktop app use the normal save-conflict flow.
- A `.zip` notebook holds a cooperative writer lock while an MCP workspace is open. Close the desktop notebook or stop the other MCP server before authorizing that archive; clean shutdown releases the lock, and strict conflicts prevent MCP from overwriting external archive replacements.
- MCP workspaces never write desktop recents, last-notebook state, or visual preferences. Notebook configuration edits stay inside the notebook or archive's `cartapacio.toml`.

## Security and privacy boundaries

- The server speaks MCP JSON-RPC over stdin/stdout only. Diagnostics go to stderr; no HTTP, WebSocket, or network listener is started and no network fetch is performed.
- Only roots passed with `--notebook` are accessible. Unknown workspace IDs, escaping paths, hidden paths, and symlink traversal are rejected before storage access.
- Tools mutate pages, resources, tasks, Trash, and notebook config through the shared atomic storage layer; mutations preserve unrelated content and leave files unchanged on validation, lock, conflict, or Trash failures.
- Productivity tools require an active, validly configured notebook productivity plugin. Disabled, unconfigured, or invalid layouts return structured errors without writing.
- `cartapacio-mcp --init dsh` validates roots and patches before writing, preserves comments and unrelated DSH entries, writes files atomically, and never touches notebook content or other MCP clients. On Flatpak it grants only the explicitly requested notebook roots, never the whole home or host filesystem.

## Troubleshooting

- **`cartapacio-mcp` is not found or reports Node.js 22+ is required:** install or update Node.js 22 or newer, ensure the Cartapacio launcher directory is on `PATH`, or use an absolute command path in the DSH profile row.
- **No DeepSeek Harness installation found:** install DeepSeek Harness, or set `DSH_HOME` to an existing native profile home. An installed Flatpak app does not need to be opened first; initialization creates the desktop profile patch automatically.
- **Flatpak desktop DSH cannot start the server or open notebooks:** rerun `cartapacio-mcp --init dsh --notebook <path>` from the host terminal, restart the Flatpak app to apply the new filesystem permissions, and start a new session. Do not grant `--filesystem=home`; grant only the notebook roots you intend to expose.
- **Flatpak error `ERR_MODULE_NOT_FOUND` for a `chunks/*.js` file:** the copied entry is missing its relative build chunks; rerun `cartapacio-mcp --init dsh --notebook <path>` so the full module graph is copied, then restart DeepSeek Harness.
- **Tools do not appear in the current DSH session:** start a new session after initialization; native profile changes reload live, but the model's tool list is per session. In Flatpak, restart the app first.
- **An update fails with a conflict:** read the page again with `read_page` and retry `update_page` with the new `contentHash`. For a `.zip` notebook, close Cartapacio or the other MCP server holding the archive lock and retry.
- **Trash tools return a plugin-inactive error:** enable the notebook's Trash plugin in Notebook Settings (or remove `trash = false` from `cartapacio.toml`) and refresh the notebook with `refresh_notebook`.

See [MCP Server and OpenMCP](../development/mcp-server.md) for the architecture and catalog-generation workflow, and [Installation](../installation.md) for launcher locations.

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
