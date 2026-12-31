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
The CLI MUST require one or more repeatable `--notebook <path>` arguments, canonicalize each to an existing readable non-hidden folder or valid `.zip` notebook file without symlink components, assign each an opaque workspace identifier, expose only those roots, reject missing, malformed, encrypted, unsafe, or invalid roots with a non-zero exit, and reject requests for unknown workspaces or escaping/hidden paths before touching storage.

#### Scenario: Multiple explicit roots are exposed
- **WHEN** the server starts with two valid `--notebook` paths, including a folder and/or a valid `.zip` notebook
- **THEN** notebook discovery lists exactly those workspaces with stable identifiers, archive stem names, and summaries

#### Scenario: Missing or invalid root fails startup
- **WHEN** the server starts with no `--notebook` argument or with a missing, hidden, symlinked, unreadable, non-directory/non-ZIP, malformed, encrypted, or locked path
- **THEN** it exits non-zero with a clear diagnostic on stderr, releases any lock taken during startup, and serves no requests

#### Scenario: Unauthorized workspace or path is rejected
- **WHEN** a tool or resource request names an unknown workspace or a path that is absolute, traverses outside the root, contains hidden segments, or passes through a symlink
- **THEN** the server returns an authorization/path error without reading or modifying notebook content

#### Scenario: GUI state does not widen MCP access
- **WHEN** the server starts with explicit roots while desktop recents or a last-opened notebook exist in XDG state
- **THEN** only the explicit roots are accessible and the server does not add or modify GUI recents or last-notebook state

### Requirement: Notebook and page read tools
The server MUST expose read-only tools to list notebooks and pages, refresh a notebook snapshot, read marker-valid pages and pending drafts, classify links, and search pages for folder and `.zip` notebook workspaces with the same semantics as the desktop app, without modifying notebook content or app state.

#### Scenario: List and read notebook pages
- **WHEN** a client lists pages for an authorized folder or `.zip` workspace and reads an existing or pending page
- **THEN** the response includes path, display title, pending state, metadata, body/source, and a content hash for existing pages

#### Scenario: Search matches desktop behavior
- **WHEN** a client searches with case, accent, typo, multi-token, or ignored-folder cases in a folder or `.zip` workspace
- **THEN** results use deterministic tolerance, ranking, snippets, and exclusions matching the desktop search contract

#### Scenario: Read-only calls write nothing
- **WHEN** a client only uses discovery, list, read, classify, and search tools
- **THEN** notebook content, archive entries, and app state remain byte-for-byte unchanged, apart from the transient cooperative sidecar lock held while an archive workspace is open

#### Scenario: Archive read-only calls preserve ZIP integrity
- **WHEN** a client performs read-only tools against an authorized `.zip` notebook
- **THEN** the archive remains a readable standard ZIP with its original entries, comments, metadata, and bytes unchanged and no new entries or sidecar configuration files are added inside it

### Requirement: Page CRUD tools
The server MUST expose tools to create pages/subpages, update page content, rename/move pages, and Trash-delete pages for folder and `.zip` notebooks while preserving Cartapacio note markers, managed timestamps, filename-derived display titles, heading rules, pending materialization, link rewrites, and atomic conflict-safe storage updates; updating a page title MUST apply the escaped slug filename rename; deletions MUST persist a restorable Trash entry before removal when active.

#### Scenario: Create and update a page safely
- **WHEN** a client creates a titled page or subpage and later updates it with the expected content hash in a folder or `.zip` notebook
- **THEN** the note is created or rewritten atomically with managed front matter, refreshed timestamps, filename-derived display title, and the old hash is rejected after another change

#### Scenario: Updating a page title renames its slug filename
- **WHEN** a client updates a page with a new title through the page update tool
- **THEN** the page file and bundle are renamed to the title's escaped slug and the returned title is derived from the new filename

#### Scenario: Rename and move preserve bundles and links
- **WHEN** a client renames or moves a page with subpages and relative links in a folder or `.zip` notebook
- **THEN** the content file and bundle move together and relative page/asset links are rewritten without touching unrelated entries

#### Scenario: Delete is recoverable
- **WHEN** a client deletes a page and later lists or restores Trash from a folder or `.zip` notebook
- **THEN** exact bytes and bundle structure are restorable until permanent deletion, and failed Trash persistence leaves the notebook archive or folder unchanged

#### Scenario: Archive mutations commit atomically
- **WHEN** a client performs a multi-write page, resource, or rename mutation in an authorized `.zip` notebook
- **THEN** the logical operation produces one atomic archive replacement, unchanged entries remain intact, and a failed commit leaves the previous archive usable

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
The server MUST expose Trash listing/restoration and format-preserving notebook configuration read/update tools only when the authorized workspace's `trash` plugin is active, scoped to that workspace's internal Trash (including inside `.zip` archives), with structured plugin-inactive errors, confirmation for permanent deletion/emptying, collision-safe restoration, and no app-wide visual preferences exposure.

#### Scenario: Restore and collision rejection
- **WHEN** a client restores a free Trash entry of an authorized folder or archive workspace with the `trash` plugin active or attempts to restore onto an occupied path
- **THEN** free targets restore exact bytes and remove the entry from that workspace's internal Trash, while collisions keep the entry and occupying files unchanged

#### Scenario: Permanent deletion requires confirmation
- **WHEN** a client deletes a Trash entry permanently or empties Trash without `confirm: true`
- **THEN** the operation is rejected without changing Trash and succeeds only with explicit confirmation against the authorized workspace's Trash

#### Scenario: Trash operations stay inside the authorized workspace
- **WHEN** a client lists, restores, deletes, or empties Trash through two different authorized notebook workspaces with active `trash` plugins
- **THEN** each workspace exposes only its own internal Trash entries, operations affect only that workspace's hidden `.cartapacio/trash` subtree or archive entries, and app-wide user-data Trash is neither read nor written

#### Scenario: Inactive Trash plugin returns structured error
- **WHEN** a client calls any Trash list, restore, permanent-delete, or empty tool for an authorized folder or archive workspace whose `trash` plugin is disabled
- **THEN** the server returns a structured plugin-inactive error without reading or modifying any file, archive entry, or Trash entry

#### Scenario: Cross-workspace Trash entry is rejected
- **WHEN** a client attempts to restore or delete a Trash entry that belongs to a different authorized workspace
- **THEN** the server returns a structured not-found/authorization error and leaves both workspaces' Trash unchanged

#### Scenario: Notebook configuration updates preserve formatting
- **WHEN** a client reads or updates notebook settings such as initial page, ignored folders, journal folder, template, overrides, or `[trash] retention` in a folder or inside an archive `cartapacio.toml` entry
- **THEN** configuration preserves comments, unrelated settings, and unknown keys while invalid edits leave the previous configuration active

#### Scenario: Archive Trash and configuration stay inside the ZIP
- **WHEN** a client deletes, restores, or permanently removes an archive Trash entry or updates archive notebook configuration
- **THEN** only the target archive's `.cartapacio/trash/` entries or root `cartapacio.toml` entry change atomically while pages, resources, and unmanaged entries remain intact and no external sidecar configuration file is created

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
MCP mutations MUST operate only on authorized folder or `.zip` roots through the shared workspace storage factory, write atomically without modifying GUI preferences or unrelated files, leave original notebook content unchanged on validation, conflict, lock, or Trash failures, and surface strict conflicts when the desktop app, another process, or an external tool changed a page or archive.

#### Scenario: Concurrent external change is not silently overwritten
- **WHEN** a page or `.zip` archive changes on disk after the MCP read and before an update
- **THEN** the stale update is rejected with a conflict error and the changed folder or archive remains intact

#### Scenario: Failure preserves original data
- **WHEN** an MCP mutation fails validation, path authorization, Trash persistence, lock ownership, or storage write in a folder or archive workspace
- **THEN** the original notebook, archive bytes, and app state remain unchanged and the error is returned to the client

#### Scenario: Archive writer lock coordinates with desktop and other MCP processes
- **WHEN** an authorized `.zip` notebook is already open with its cooperative writer lock held by the desktop app or another MCP server
- **THEN** starting a second MCP root for that archive fails with a clear invalid-root diagnostic without overwriting or modifying the archive

#### Scenario: Archive lock lifecycle follows server shutdown
- **WHEN** the MCP server completes startup, fails startup midway through multiple roots, or shuts down cleanly on stdin EOF or signal
- **THEN** archive locks acquired by the server are released or left recoverable without blocking later desktop or MCP opens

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

### Requirement: DeepSeek Harness initialization command
The `cartapacio-mcp` CLI MUST accept `--init dsh` together with one or more repeatable `--notebook <path>` arguments to configure DeepSeek Harness and exit without starting the stdio MCP server. It MUST reject missing roots, unknown client names, invalid roots, and option combinations that conflict with `--init`, and its help text MUST document the command.

#### Scenario: Initialization runs without starting the server
- **WHEN** a user runs `cartapacio-mcp --init dsh --notebook /valid/notebook` with a detected DSH profile
- **THEN** the command writes the DeepSeek Harness configuration, prints a summary of changed profiles, and exits successfully without reading MCP protocol input or emitting protocol messages on stdout

#### Scenario: Invalid initialization input fails before writing
- **WHEN** a user runs `--init dsh` with no `--notebook`, an unknown client, a missing or invalid notebook root, or a conflicting utility flag
- **THEN** the command exits non-zero with a clear diagnostic on stderr and leaves every DSH profile and Flatpak permission unchanged

### Requirement: DeepSeek Harness profile discovery
The initialization command MUST discover native DSH homes from `DSH_HOME` when set or `~/.dsh` otherwise, the Linux Flatpak home `~/.var/app/com.deepseek.harness/data/dsh` when present, and every existing `profiles/<name>/cordis.patch.yml`. When the Flatpak app is installed but uninitialized, it MUST create the `desktop` profile patch. It MUST fail without writes when no DSH installation is found.

#### Scenario: Native and Flatpak profiles are discovered
- **WHEN** initialization finds a native DSH profile and a Flatpak desktop profile
- **THEN** both profile patch files are selected as update targets

#### Scenario: Flatpak profile is created before first launch
- **WHEN** the DSH Flatpak app is installed but has never been opened, and no Flatpak profile patch exists yet
- **THEN** initialization creates `profiles/desktop/cordis.patch.yml` with the Cartapacio row so the first DSH launch preserves it

#### Scenario: Missing profiles fails cleanly
- **WHEN** no DSH installation or existing DSH profile patch is found
- **THEN** initialization exits non-zero with an actionable diagnostic and writes nothing

### Requirement: DeepSeek Harness server row upsert
Each target profile patch MUST contain exactly one `mcp-server-cartapacio` server row using `@deepseek-ai/dsh-mcp-manager/server` with `serverName: cartapacio`. Updates MUST preserve comments, formatting, and unrelated patch entries, remain idempotent across repeated runs, and refuse malformed patch files.

#### Scenario: Profiles receive the Cartapacio server row
- **WHEN** initialization updates native and Flatpak DSH profile patches
- **THEN** both patches contain the Cartapacio MCP server row and all unrelated patch entries remain unchanged

#### Scenario: Repeated initialization stays idempotent
- **WHEN** a user runs the same initialization command twice against a profile
- **THEN** the profile patch still contains exactly one `mcp-server-cartapacio` row with the current canonical notebook roots and preserved comments

#### Scenario: Malformed profile prevents partial writes
- **WHEN** one discovered profile patch is malformed YAML or a target fails preflight validation
- **THEN** the command exits non-zero without modifying any discovered profile patch file

### Requirement: Native DeepSeek Harness launch configuration
For native DSH profiles, initialization MUST generate a stdio row that launches the current Node.js runtime and the bundled MCP entry directly with the canonical `--notebook` paths, without relying on the launcher wrapper being on `PATH`.

#### Scenario: Native profile uses the host runtime
- **WHEN** initialization targets a native DSH profile with folder and `.zip` notebook roots
- **THEN** the row's `command`, `args`, and `env` launch the current Node.js executable and bundled MCP entry with the canonical notebook paths

### Requirement: Flatpak DeepSeek Harness launch configuration and permissions
For the Flatpak desktop profile, initialization MUST copy the MCP bundle entry and every relative imported module into the Flatpak-visible DSH data directory, generate a row launching that copy with DSH's bundled runtime, and grant the Flatpak app user filesystem access only to the authorized notebook roots. The summary MUST say to restart a changed existing profile or to start DSH when creating a fresh profile.

#### Scenario: Flatpak profile uses the bundled runtime and narrow permissions
- **WHEN** initialization targets the Flatpak desktop profile
- **THEN** the standalone MCP bundle entry and its relative chunk modules are copied into the Flatpak-visible DSH data directory, the row launches the copied entry through DSH's bundled runtime, Flatpak user filesystem permissions add only the requested canonical roots for `com.deepseek.harness`, and the summary reports either the restart requirement for an existing profile or the start instruction for a newly created profile

### Requirement: Non-destructive initialization guarantees
Initialization MUST validate roots with the same canonical folder/`.zip` rules as the MCP server without opening workspaces, acquiring notebook locks, or modifying notebook content or GUI state, MUST write profile and bundle files atomically while preserving file permissions, MUST NOT make network requests or modify other MCP clients, and MUST report every changed profile, copied bundle, and Flatpak permission update.

#### Scenario: Initialization leaves notebooks untouched
- **WHEN** initialization runs successfully against folder and `.zip` notebook roots
- **THEN** notebook bytes, archive locks, and Cartapacio GUI preferences or recent state remain unchanged

#### Scenario: Failed write preserves the previous profile
- **WHEN** writing a profile patch or Flatpak bundle fails during initialization
- **THEN** the previous file remains intact and the command exits non-zero with the failed path in its diagnostic
