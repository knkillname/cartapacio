# Spec Delta

## ADDED Requirements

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
