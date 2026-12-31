# Proposal

## Why

Setting up `cartapacio-mcp` in DeepSeek Harness (DSH) currently requires hand-editing a profile patch, locating the right YAML row shape, and discovering whether DSH runs natively or inside a Flatpak sandbox. That friction makes a local stdio server feel fragile and discourages users from connecting their notebooks. OS-59 should make DeepSeek Harness onboarding automatic — one command or one agent prompt — while still documenting the complete MCP handbook for compatible stdio clients.

## What Changes

- Add `cartapacio-mcp --init dsh --notebook <path> [--notebook <path>...]` to configure every detected DeepSeek Harness profile idempotently from one command, without starting the MCP server or touching notebook content.
- Detect native DSH homes (`DSH_HOME` or `~/.dsh`) and the Linux Flatpak desktop DSH home (`~/.var/app/com.deepseek.harness/data/dsh`), discover their existing profiles, and upsert the `mcp-server-cartapacio` server row in each profile's `cordis.patch.yml` while preserving comments, formatting, and unrelated patch entries.
- For native profiles, write a stdio row that launches the current Node.js runtime and bundled MCP entry directly. For the Flatpak desktop profile, copy the self-contained MCP bundle into the Flatpak-visible DSH data directory, launch it with DSH's bundled Electron/Node runtime, and add only the explicitly requested notebook paths to the Flatpak filesystem permissions so DSH can reach them after restart.
- Validate notebook roots, discover/parse all targets and prepare writes before mutating anything, write files atomically, report every changed profile/copied bundle/permission update, and fail with actionable diagnostics when no DSH profile is found or a profile patch is malformed.
- Deliver the OS-59 MCP handbook page covering one-command setup, a copy-paste "one prompt for DeepSeek Harness" setup prompt, manual configuration fallback, tool/resource/prompt usage with real catalog examples, folder and `.zip` notebook locking/conflicts, Trash/config/plugin behavior, security/stdio-only boundaries, and troubleshooting for native and Flatpak DSH.
- Update the existing MCP server documentation, documentation notebook navigation, installation guidance, and changelog entry; keep the OpenMCP catalog unchanged because no tool, resource, or prompt changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `mcp-server`: add the `--init dsh` client-configuration command with native and Flatpak DeepSeek Harness detection, idempotent profile-patch updates, Flatpak bundle/permission handling, preflight validation, and atomic writes.

## Impact

- CLI and MCP host: `src/mcp/cli.ts`, `src/mcp/index.ts`, a new DSH initializer module under `src/mcp/`, and shared root validation reuse in `src/mcp/roots.ts`.
- Tests: CLI parsing/help tests, new initializer unit and filesystem tests covering native profiles, Flatpak profiles, idempotence, comment/unrelated-entry preservation, malformed input, root validation, preflight atomicity, and documentation checks.
- Documentation: new MCP handbook page under `docs/`, updates to `docs/user-guide.md`, `docs/home.md`, `docs/installation.md`, `docs/development/mcp-server.md`, `README.md` if links are needed, and `CHANGELOG.md`.
- No MCP protocol, tool catalog, OpenMCP, notebook format, Electron IPC, renderer, or network behavior changes.
