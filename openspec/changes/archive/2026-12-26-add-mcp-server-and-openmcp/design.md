# Design

## Context

See `proposal.md` for motivation and `specs/mcp-server/spec.md`, `specs/release-installer/spec.md`, and `specs/debian-packaging/spec.md` for the behavioral contract.

Cartapacio already has an isomorphic core (`src/core/`) and Node host adapters (`src/electron/main/adapters/`) for atomic storage, canonical paths, Trash/recovery, scanning, note codecs, search, tasks, resources, configuration, and page information. `NotebookService` implements the full operation set but is currently shaped around one active GUI workspace and updates XDG GUI state when opening notebooks. The project forbids a local HTTP loopback server, network fetching, and third-party plugin execution. Electron fuses must keep the desktop renderer hardened; the MCP server is a separate Node process and must not weaken the Electron boundary.

## Goals / Non-Goals

**Goals:**

- A standalone Node 22+ `cartapacio-mcp` CLI speaking MCP JSON-RPC over stdio, usable without Electron or a display.
- One shared catalog for runtime MCP tools/resources/prompts and the generated OpenMCP 1.0.0 description (`openmcp.json`), validated offline and drift-checked.
- Full authorized-root CRUD reusing core semantics and Node adapters instead of reimplementing notebook rules.
- Safe concurrent operation with the GUI: atomic writes, optimistic page-update hashes, Trash-backed deletion, explicit confirmation for permanent Trash operations, no writes outside authorized roots and XDG app data.
- Release packaging, Debian package, installer, and docs for `cartapacio-mcp` while keeping desktop installation independent of Node.

**Non-Goals:**

- HTTP/SSE/WebSocket transports, network access, remote hosting, authentication servers, or a browser extension.
- Embedded in-app MCP controls or exposing app-wide visual preferences (theme/global plugin preferences) over MCP.
- Third-party plugins/tools loaded at runtime.
- Changes to Markdown/front-matter formats, existing notebook storage layout, or GUI behavior.

## Decisions

### Shared pure catalog and OpenMCP generation

Create `src/core/mcp/` with pure TypeScript modules:

- `catalog.ts`: typed descriptors for every tool, resource/template, and prompt, including name, description, input/output JSON Schemas, annotations (read-only/destructive/idempotent), and validation rules.
- `validate.ts`: JSON Schema/DTO validation for tool arguments, results, workspace IDs, and resource URIs using a bundled validator (`ajv` with draft 2020-12 support) with no Node/Electron/DOM imports.
- `omd.ts`: deterministic generator returning the OpenMCP 1.0.0 document (`openmcp: "1.0.0"`, `info`, `tools`, `resources`, `prompts`, optional `$self`) from the catalog. The repo root `openmcp.json` is generated from this function and checked for drift.

Tool names in the catalog:

- Discovery/read: `list_notebooks`, `refresh_notebook`, `list_pages`, `read_page`, `search_pages`, `classify_link`.
- Pages: `create_page`, `update_page`, `rename_page`, `move_page`, `delete_page`.
- Metadata/tasks/journal: `get_page_properties`, `set_page_tags`, `list_pending_tasks`, `complete_task`, `open_journal`, `journal_calendar`.
- Resources: `list_resources`, `add_resource`, `rename_resource`, `delete_resource`.
- Trash/config: `list_trash`, `restore_trash_entry`, `delete_trash_entry`, `empty_trash`, `get_notebook_config`, `update_notebook_config`.

Resources use `cartapacio://<workspaceId>` for notebook summaries and `cartapacio://<workspaceId>/<notebook-relative-path>` for marker-valid pages, with resource templates for discovery. Prompts are `review_pending_tasks`, `summarize_page`, and `organize_notebook`; each declares typed arguments (including optional language/locale) and returns complete MCP prompt messages that reference available tools/resources and instruct responses in the user's language.

Vendor the upstream OpenMCP 1.0.0 JSON Schema in `packaging/openmcp-v1.0.0.schema.json` with provenance/license note; tests validate `openmcp.json` offline with Ajv and compare catalog descriptors to the file. No network fetch is required during dev, tests, build, or runtime.

### Headless Node runtime and multi-workspace service reuse

Refactor the Node notebook service minimally to support multiple authorized workspaces and a headless option:

- Replace the single `current` active workspace assumption with a workspace map keyed by opaque workspace IDs while keeping GUI "current workspace" behavior through one selected ID. `requireWorkspace` looks up the map; active/close semantics for the GUI stay unchanged.
- Add a constructor option (default enabled for Electron) controlling mutations to GUI-only XDG state: recents, last notebook, last page, and window-independent UI state. MCP passes `persistGuiState: false` and never reads/writes desktop state to choose roots.
- Track per-workspace state and diagnostics in memory; operations still use existing core functions and Node adapters (`NodeStorageAdapter`, `NodePlatformPaths`, Trash/recovery stores, core scanning/saving/rewrite/resource/config/task/search modules). Split any service helpers needed to keep `service.ts` under the 1,000-line limit.
- For MCP process jobs, use the existing worker-thread runner with the bundled worker entry; no Electron imports are permitted in the MCP bundle.

The MCP runtime starts from explicit `--notebook` paths only: validate/canonicalize each with the same non-hidden/non-symlink/directory rules, reject duplicate or invalid roots, assign opaque IDs, and expose them via `list_notebooks`. URLs and tool arguments are mapped only through this map.

### Protocol server and tool/result semantics

- Use `@modelcontextprotocol/sdk` (bundled into the MCP output) for MCP stdio transport and protocol compliance; keep the SDK types behind a thin adapter so tests can exercise the core catalog/dispatch in-process.
- Build `src/mcp/index.ts` as an additional `out/main/mcp.js` entry in the existing electron-vite main build (dependencies bundled, only Electron/Node built-ins external). The MCP entry must not import Electron; Node protocol tests spawn `node out/main/mcp.js` and assert stdout carries only newline-delimited JSON-RPC.
- CLI parsing supports repeatable `--notebook <path>`, `--help`, `--version`, and `--print-openmcp` (deterministic generation hook); unknown/invalid options fail on stderr. Normal server mode writes diagnostics only to stderr.
- Tool calls validate arguments against the catalog schema first, authorize workspace/path, invoke a domain dispatcher, validate the result against the output schema, and return MCP text content plus structured content where supported. Errors map to structured JSON-RPC/MCP errors or `isError` tool results with stable codes/messages; stdout is never polluted.
- `update_page` requires `expectedHash` from `read_page` (or a prior update result) and rejects mismatches without writing. `add_resource` accepts `name` plus inline `text` or `base64` content only. Permanent Trash deletion/empty requires `confirm: true`. Resource and prompt handlers share root lookups and validation.

### Package, launcher, and client workflow

- Add `src/mcp/` host modules and `mcp` entry to the main build; add `npm run mcp` (`electron-vite build` then run `node out/main/mcp.js`) and package dependency `@modelcontextprotocol/sdk` plus JSON Schema validator dependency.
- Release staging adds top-level `cartapacio-mcp` bash launcher resolving the bundle/prefix like `cartapacio` and executing `node "$APP_DIR/resources/app/out/main/mcp.js" "$@"`, checking Node.js 22+ availability only when invoked (desktop launcher remains unchanged).
- `build-deb.sh` installs `/usr/bin/cartapacio-mcp` from staged input, requires it like the other launch inputs, and adds `nodejs` to declared runtime dependencies. `install.sh` validates and atomically installs/updates `bin/cartapacio-mcp` alongside `bin/cartapacio` from the verified archive.
- Update packaging/installer tests for archive/deb contents, launcher execution/Node check, dependency metadata, and Windows/macOS-independent Node CLI behavior. Update installation/developer/user docs and the documentation notebook with client configuration (OpenCode/Claude-style stdio command), tool/resource/prompt catalog, root/security model, OpenMCP regeneration/validation, and limitations.

## Diagram

```mermaid
classDiagram
    class McpCatalog {
      +tools: ToolDescriptor[]
      +resources: ResourceDescriptor[]
      +prompts: PromptDescriptor[]
      +validateInput(name, args)
      +validateOutput(name, result)
    }
    class OpenMcpGenerator {
      +generate(catalog): OpenMcpDescription
      +writeOpenMcpJson()
    }
    class McpServer {
      +stdioTransport()
      +listTools()
      +callTool(name, args, workspace)
      +listResources()
      +readResource(uri)
      +listPrompts()
      +getPrompt(name, args)
    }
    class AuthorizedRoots {
      +addRoot(path): WorkspaceId
      +resolveWorkspace(id)
      +resolvePath(id, relPath)
    }
    class HeadlessNotebookRuntime {
      +openAuthorizedRoots()
      +workspaceOperations()
      +persistGuiState = false
    }
    class NotebookService {
      +workspacesByWorkspaceId()
      +coreOperations()
    }
    class Packaging {
      +cartapacio-mcpLauncher()
      +debianNodejsDependency()
      +installerAtomicUpdate()
    }

    McpCatalog --> OpenMcpGenerator : single source
    McpServer --> McpCatalog : descriptors/validation
    McpServer --> AuthorizedRoots : authorization
    McpServer --> HeadlessNotebookRuntime : dispatch
    HeadlessNotebookRuntime --> NotebookService : reuse operations
    OpenMcpGenerator --> Packaging : published openmcp.json
```

```mermaid
sequenceDiagram
    participant Client as MCP client
    participant CLI as cartapacio-mcp
    participant Roots as AuthorizedRoots
    participant Runtime as NotebookService (headless)
    participant Disk as Notebook + XDG Trash
    Client->>CLI: tools/call update_page {workspaceId, path, expectedHash, title, body}
    CLI->>Roots: authorize workspace + normalize path
    Roots-->>CLI: canonical workspace/path
    CLI->>Runtime: savePage(ws, payload with baseline hash)
    Runtime->>Disk: atomic compare + temp write + fsync + rename
    Disk-->>Runtime: success or conflict
    Runtime-->>CLI: SavePageResult or error
    CLI-->>Client: JSON-RPC result / structured error
```

Architecture applies SOLID/DRY/KISS: the catalog is the single source for schemas/OMD and protocol exposure (DRY); protocol transport, authorization, dispatch, and storage rules are separate responsibilities (SRP); the MCP host reuses the pure core and Node notebook service instead of duplicating file/link/trash logic; the stdio adapter stays thin; no additional HTTP/server framework or runtime plugin system is introduced (KISS).

## Risks / Trade-offs

- **MCP dependency/SDK version drift** → Pin `@modelcontextprotocol/sdk`, wrap transport in a thin adapter, and test initialize/list/call/error/EOF over real stdio; keep `openmcp.json` schema validation offline.
- **Refactoring `NotebookService` for multi-workspace/headless mode could regress GUI behavior** → Preserve existing IPC/service tests, keep GUI persistence enabled by default, and add focused tests for `persistGuiState: false`, multiple roots, active workspace switching, and service line limit.
- **Concurrent LLM and GUI edits** → Require `expectedHash` on page update; rely on atomic storage compare/write and explicit conflict errors; GUI watcher/conflict behavior remains unchanged.
- **Node runtime absent on desktop release hosts** → Desktop launch stays Node-independent; only `cartapacio-mcp` checks Node 22+ with an actionable message; Debian declares `nodejs`; docs explain the requirement.
- **Bundle size/packaging of SDK + validation library** → Bundle only in `out/main/mcp.js` via existing main build; verify packaged `resources/app` has no external npm imports and run packaged CLI smoke tests.
- **OpenMCP schema licensing/provenance** → Vendor schema with upstream source/version and license note; tests fail if `openmcp.json` does not validate or drifts from catalog.
- **Protocol stdout purity** → Use stderr for all CLI diagnostics and tests that capture stdout as strict NDJSON JSON-RPC; avoid `console.log` in shared modules.
- **Destructive operations through automation** → Deletes go to Trash; permanent delete/empty require explicit `confirm: true`; tests cover missing/false confirmation and collision-safe restore.

## Migration Plan

1. Add the catalog, validator, OpenMCP generator, vendored schema, and tests; generate `openmcp.json`.
2. Refactor the Node notebook service for multi-workspace headless operation without changing existing GUI behavior; add regression tests.
3. Implement the MCP CLI/server, resource/prompt handlers, build entry, and stdio tests.
4. Wire `cartapacio-mcp` into release tarball, Debian package/control, installer, packaging tests, and docs/spec parity; run the full strict verification gate and E2E suite.
5. Rollback is removing the new CLI/build entry/packaging files and keeping existing GUI/notebook behavior intact; no notebook format migration is involved.
