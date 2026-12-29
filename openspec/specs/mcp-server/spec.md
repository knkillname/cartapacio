# mcp-server Specification

## Purpose

Provide a local, stdio-only MCP server for authorized Cartapacio notebooks plus a generated OpenMCP 1.0.0 description of its tools, resources, and prompts.

## Requirements

### Requirement: Stdio MCP server CLI
The repository MUST provide a `cartapacio-mcp` Node.js 22+ CLI that serves Model Context Protocol JSON-RPC over stdin/stdout, advertises tools, resources, and prompts, supports initialization, discovery, calls/reads, cancellation, and structured errors, writes only protocol messages to stdout with diagnostics on stderr, runs without a GUI display, and MUST NOT start an HTTP/WebSocket loopback server or make network requests.

#### Scenario: Server starts and negotiates over stdio
- **WHEN** a client launches `cartapacio-mcp --notebook /valid/notebook` and sends MCP initialize and capability discovery requests on stdin
- **THEN** the process returns valid JSON-RPC MCP responses on stdout and keeps diagnostics off protocol stdout

#### Scenario: Tools, resources, and prompts are discoverable
- **WHEN** a client requests the MCP tools, resources, resource templates, and prompts lists
- **THEN** the server returns descriptors with JSON Schemas matching its shared catalog

#### Scenario: Invalid requests fail without terminating the server
- **WHEN** a client sends malformed JSON, an unknown method, or invalid tool/prompt arguments
- **THEN** the server returns a structured JSON-RPC error and remains available for later requests

#### Scenario: Clean EOF shutdown
- **WHEN** the client closes stdin
- **THEN** the server exits cleanly without corrupting notebook files or starting background listeners

### Requirement: Authorized notebook roots
The CLI MUST require one or more repeatable `--notebook <path>` arguments, canonicalize each to an existing readable non-hidden directory without symlink components, assign each an opaque workspace identifier, expose only those roots, reject missing or invalid roots with non-zero exit, and reject tool/resource requests for unknown workspaces or escaping/symlinked paths before touching files.

#### Scenario: Multiple explicit roots are exposed
- **WHEN** the server starts with two valid `--notebook` directories
- **THEN** notebook discovery lists exactly those two workspaces with stable identifiers and summaries

#### Scenario: Missing or invalid root fails startup
- **WHEN** the server starts with no `--notebook` argument or with a missing, hidden, symlinked, unreadable, or non-directory path
- **THEN** it exits non-zero with a clear diagnostic on stderr and serves no requests

#### Scenario: Unauthorized workspace or path is rejected
- **WHEN** a tool or resource request names an unknown workspace or a path that is absolute, traverses outside the root, or passes through a symlink
- **THEN** the server returns an authorization/path error without reading or modifying any file

#### Scenario: GUI state does not widen MCP access
- **WHEN** the server starts with explicit roots while desktop recents or a last-opened notebook exist in XDG state
- **THEN** only the explicit roots are accessible and the server does not add or modify GUI recents or last-notebook state

### Requirement: Notebook and page read tools
The server MUST expose read-only tools to list notebooks and pages, refresh a notebook snapshot, read marker-valid pages and pending drafts, classify links, and search pages with the same case/accent/typo tolerance, ranking, snippets, pending-page matching, and ignored/hidden/symlink/non-note exclusions as the desktop app, without modifying notebook files.

#### Scenario: List and read notebook pages
- **WHEN** a client lists pages for an authorized workspace and reads an existing or pending page
- **THEN** the response includes path, display title, pending state, metadata, body/source, and a content hash for existing pages

#### Scenario: Search matches desktop behavior
- **WHEN** a client searches with case, accent, typo, multi-token, or ignored-folder cases
- **THEN** results use deterministic tolerance, ranking, snippets, and exclusions matching the desktop search contract

#### Scenario: Read-only calls write nothing
- **WHEN** a client only uses discovery, list, read, classify, and search tools
- **THEN** notebook files and app state remain byte-for-byte unchanged

### Requirement: Page CRUD tools
The server MUST expose tools to create pages/subpages, update page content, rename/move pages, and Trash-delete pages while preserving Cartapacio note markers, managed timestamps, title-heading rules, pending materialization, atomic permission-preserving writes, and link rewrites. Updates MUST require the content hash returned by a read and reject stale or conflicting writes; deletions MUST persist a restorable Trash entry before removal.

#### Scenario: Create and update a page safely
- **WHEN** a client creates a titled page or subpage and later updates it with the expected content hash
- **THEN** the note is created or rewritten atomically with managed front matter, refreshed timestamps, and the old hash is rejected after another change

#### Scenario: Rename and move preserve bundles and links
- **WHEN** a client renames or moves a page with subpages and relative links
- **THEN** the content file and bundle move together and relative page/asset links are rewritten without touching unrelated files

#### Scenario: Delete is recoverable
- **WHEN** a client deletes a page and later lists or restores Trash
- **THEN** exact bytes and bundle structure are restorable until permanent deletion, and failed Trash persistence leaves the notebook unchanged

### Requirement: Metadata, task, journal, and resource tools
The server MUST expose tools for page properties and string tags, pending task listing/completion, journal entry opening and calendar marks, and resource listing/addition/rename/Trash deletion. Resource additions MUST accept inline text/base64 data only, create collision-safe bundle paths, and materialize pending pages; task, tag, and resource mutations MUST use the same atomic note/resource rules as the desktop app.

#### Scenario: Properties, tags, and pending materialization
- **WHEN** a client reads properties, updates string tags, and adds a tag to a pending page
- **THEN** properties reflect current notebook data, tags persist without disturbing unrelated metadata, and pending pages materialize only when changed

#### Scenario: Tasks and journal respect plugins/configuration
- **WHEN** a client lists/completes pending tasks or opens journal entries and calendar marks
- **THEN** task syntax and exact markers, ignored-folder exclusions, configured journal folders, templates, and plugin availability follow the notebook contract

#### Scenario: Resources use inline data and Trash
- **WHEN** a client adds inline text or base64 bytes, renames a resource, or deletes a resource
- **THEN** the bundle receives collision-safe content, links rewrite on rename, deletes persist a Trash entry, and host filesystem paths outside the notebook are never accepted as input

### Requirement: Trash and configuration tools
The server MUST expose Trash listing/restoration and format-preserving notebook configuration read/update tools only when the authorized workspace's `trash` plugin is active, scoped to that workspace's internal Trash; inactive plugins MUST return a structured plugin-inactive error. Permanent deletion and emptying MUST require explicit confirmation; restoration MUST reject path collisions; configuration updates MUST preserve formatting; app-wide visual preferences MUST NOT be exposed.

#### Scenario: Restore and collision rejection
- **WHEN** a client restores a free Trash entry of an authorized workspace with the `trash` plugin active or attempts to restore onto an occupied path
- **THEN** free targets restore exact bytes and remove the entry from that workspace's internal Trash, while collisions keep the entry and occupying files unchanged

#### Scenario: Permanent deletion requires confirmation
- **WHEN** a client deletes a Trash entry permanently or empties Trash without `confirm: true`
- **THEN** the operation is rejected without changing Trash and succeeds only with explicit confirmation against the authorized workspace's Trash

#### Scenario: Trash operations stay inside the authorized workspace
- **WHEN** a client lists, restores, deletes, or empties Trash through two different authorized notebook workspaces with active `trash` plugins
- **THEN** each workspace exposes only its own internal Trash entries, operations affect only that workspace's hidden `.cartapacio/trash` subtree, and app-wide user-data Trash is neither read nor written

#### Scenario: Inactive Trash plugin returns structured error
- **WHEN** a client calls any Trash list, restore, permanent-delete, or empty tool for an authorized workspace whose `trash` plugin is disabled
- **THEN** the server returns a structured plugin-inactive error without reading or modifying any file or Trash entry

#### Scenario: Cross-workspace Trash entry is rejected
- **WHEN** a client attempts to restore or delete a Trash entry that belongs to a different authorized workspace
- **THEN** the server returns a structured not-found/authorization error and leaves both workspaces' Trash unchanged

#### Scenario: Notebook configuration updates preserve formatting
- **WHEN** a client reads or updates notebook settings such as initial page, ignored folders, journal folder, template, overrides, or `[trash] retention`
- **THEN** `cartapacio.toml` preserves comments, unrelated settings, and unknown keys while invalid edits leave the previous file active

#### Scenario: Global visual preferences stay outside MCP
- **WHEN** a client inspects or calls the tool catalog
- **THEN** no tool modifies app-wide color themes or global plugin preferences

### Requirement: MCP resources
The server MUST expose MCP resources and resource templates for authorized notebook summaries and pages using `cartapacio://<workspaceId>/<notebook-relative-path>` URIs, returning Markdown source and metadata, resolving through the same marker, ignore, and containment rules, and rejecting unknown workspaces or invalid paths.

#### Scenario: List and read page resources
- **WHEN** a client lists resources or reads a valid page resource URI
- **THEN** it receives the page's Markdown source and metadata for an authorized workspace

#### Scenario: Resource safety failures
- **WHEN** a client reads a URI for an unknown workspace, an ignored/non-note file, or an escaping/symlinked path
- **THEN** the server returns a not-found or authorization error without reading outside authorized roots

### Requirement: MCP prompts
The server MUST expose MCP prompts `review_pending_tasks`, `summarize_page`, and `organize_notebook` with validated arguments and complete prompt messages that reference available tools/resources, preserve the requested language or user locale, and return structured MCP errors for unknown prompts or invalid arguments.

#### Scenario: Prompt discovery and retrieval
- **WHEN** a client lists prompts and requests one of the predefined prompts with valid arguments
- **THEN** the response provides a complete prompt definition and messages suitable for the current notebook and page

#### Scenario: Invalid prompt request
- **WHEN** a client requests an unknown prompt or omits/invalidates a required argument
- **THEN** the server returns an MCP error without mutating notebook data

### Requirement: OpenMCP description generation
The repository MUST publish `openmcp.json` generated from the same tool/resource/prompt catalog used by the MCP server, conforming to OpenMCP 1.0.0 with root `openmcp: "1.0.0"`, `info`, and complete maps of tools, resources, and prompts with descriptions and input/output JSON Schemas. Offline validation and tests MUST fail on schema violations or drift between the server catalog and the description.

#### Scenario: Generated description validates
- **WHEN** the OpenMCP description is validated against the OpenMCP 1.0.0 schema offline
- **THEN** it conforms with required root fields, info metadata, and valid tool/resource/prompt objects

#### Scenario: Catalog drift is detected
- **WHEN** a tool, resource, prompt, or schema changes in the shared catalog without regenerating `openmcp.json`
- **THEN** the test/verification gate fails and reports the mismatch

#### Scenario: Description covers the runtime surface
- **WHEN** the MCP server lists tools, resources, and prompts
- **THEN** every advertised name and schema matches the corresponding OpenMCP description entry

### Requirement: MCP runtime safety and concurrency
MCP mutations MUST operate only on authorized roots and app XDG data, write atomically without modifying GUI preferences or files outside the target notebook, leave original files unchanged on validation, conflict, or Trash failures, and surface conflicts when the desktop app or another process changed a page. The server MUST NOT fetch remote content or execute third-party plugins.

#### Scenario: Concurrent external change is not silently overwritten
- **WHEN** a page changes on disk after the MCP read and before an update
- **THEN** the stale update is rejected with a conflict error and the changed file remains intact

#### Scenario: Failure preserves original data
- **WHEN** an MCP mutation fails validation, path authorization, Trash persistence, or storage write
- **THEN** the original notebook and app state remain unchanged and the error is returned to the client

#### Scenario: No network or third-party execution
- **WHEN** the MCP server handles requests
- **THEN** it performs no remote content/network fetches and loads only bundled first-party code

### Requirement: Productivity workflow MCP tools
For an authorized notebook where the productivity plugin is active and its layout is valid, the server MUST expose `get_productivity_overview` and `capture_productivity_item`. Overview MUST return current inbox, next actions, projects, waiting, scheduled, someday, and review signals using shared workflow semantics; capture MUST append a raw inbox bullet atomically. It MUST NOT expose classification mutation or modify GUI preferences.

#### Scenario: Active configured notebook exposes productivity tools
- **WHEN** a client calls `get_productivity_overview` for an authorized workspace whose productivity plugin is active and configured
- **THEN** the result lists the same inbox items, next actions, projects, waiting items, scheduled commitments, someday items, and review signals as the desktop workflow for current files

#### Scenario: Capture appends an inbox bullet through MCP
- **WHEN** a client calls `capture_productivity_item` with non-empty text
- **THEN** one top-level raw bullet is atomically appended to the configured inbox, the result reports success without creating a checkbox, and conflicts leave the file unchanged

#### Scenario: Inactive or unconfigured plugin is rejected
- **WHEN** a client calls either productivity tool for a notebook where the plugin is disabled or a required path is missing, invalid, or ignored
- **THEN** the server returns a structured error and does not create or modify any file

#### Scenario: Productivity tools cannot mutate classification
- **WHEN** the MCP tool catalog is inspected
- **THEN** it contains no tool that automatically clarifies, moves, schedules, delegates, discards, or completes productivity items through an inferred classification

#### Scenario: Overview and OpenMCP stay synchronized
- **WHEN** OpenMCP description validation and catalog drift tests run
- **THEN** both productivity tools have schemas matching the runtime catalog and `openmcp.json`

### Requirement: Productivity review prompt
The server MUST expose a typed `review_productivity` prompt accepting a workspace identifier and optional language. It MUST return complete messages that reference productivity tools and resources, preserve the requested language or locale, instruct assistants to propose classifications without silently editing notes, and return structured errors for unknown workspaces or invalid arguments.

#### Scenario: Review prompt references productivity tools
- **WHEN** a client requests `review_productivity` for an authorized workspace with the plugin active
- **THEN** the returned prompt asks for a review using `get_productivity_overview` and page resources and instructs the assistant to propose inbox classifications rather than apply them

#### Scenario: Review prompt respects requested language
- **WHEN** the prompt request includes a supported language or locale
- **THEN** the prompt instructs the assistant to respond in that language while keeping stored metadata and paths unchanged

#### Scenario: Invalid review prompt input fails structurally
- **WHEN** the prompt request names an unknown workspace or omits the required workspace identifier
- **THEN** the server returns a structured MCP error without reading or modifying notebook files

#### Scenario: Reading the prompt writes nothing
- **WHEN** a client requests `review_productivity` and does not call a mutation tool
- **THEN** notebook files and GUI preferences remain unchanged
