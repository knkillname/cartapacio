# Spec Delta

## MODIFIED Requirements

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
The server MUST expose tools to create pages/subpages, update page content, rename/move pages, and Trash-delete pages for folder and `.zip` notebooks while preserving Cartapacio note markers, managed timestamps, heading rules, pending materialization, link rewrites, and atomic conflict-safe storage updates; deletions MUST persist a restorable Trash entry before removal when active.

#### Scenario: Create and update a page safely
- **WHEN** a client creates a titled page or subpage and later updates it with the expected content hash in a folder or `.zip` notebook
- **THEN** the note is created or rewritten atomically with managed front matter, refreshed timestamps, and the old hash is rejected after another change

#### Scenario: Rename and move preserve bundles and links
- **WHEN** a client renames or moves a page with subpages and relative links in a folder or `.zip` notebook
- **THEN** the content file and bundle move together and relative page/asset links are rewritten without touching unrelated entries

#### Scenario: Delete is recoverable
- **WHEN** a client deletes a page and later lists or restores Trash from a folder or `.zip` notebook
- **THEN** exact bytes and bundle structure are restorable until permanent deletion, and failed Trash persistence leaves the notebook archive or folder unchanged

#### Scenario: Archive mutations commit atomically
- **WHEN** a client performs a multi-write page, resource, or rename mutation in an authorized `.zip` notebook
- **THEN** the logical operation produces one atomic archive replacement, unchanged entries remain intact, and a failed commit leaves the previous archive usable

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
