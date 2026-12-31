# Design

## Context

`cartapacio-mcp` is a bundled Node.js 22+ stdio entry (`out/main/mcp.js`) built by electron-vite; it has no third-party runtime imports but imports sibling build chunks such as `./chunks/workspace-storage-*.js` and therefore must be copied together with its relative module graph. Its CLI currently parses only `--notebook`, `--print-openmcp`, `--version`, and `--help`, and `src/mcp/roots.ts` owns canonical folder/`.zip` root validation.

DeepSeek Harness (DSH) loads MCP servers from profile composition patches at `$DSH_HOME/profiles/<name>/cordis.patch.yml` (or `~/.dsh/profiles/...`). A server row uses `name: '@deepseek-ai/dsh-mcp-manager/server'`, a unique `id`, and a `config` with `serverName`, `transport: stdio`, `command`, `args`, and optional `env`. The Linux Flatpak desktop app keeps its DSH home at `~/.var/app/com.deepseek.harness/data/dsh`, has no host filesystem or host Node.js access, exposes its DSH home at the same absolute path inside and outside the sandbox, and ships Electron/Node at `/app/main/deepseek-harness`; Flatpak filesystem permissions are granted per application with `flatpak override --user --filesystem=<path> com.deepseek.harness` and take effect on the next launch.

See `proposal.md` for motivation and `specs/mcp-server/spec.md` for the behavior contract.

## Goals / Non-Goals

**Goals:**

- One deterministic command configures every existing native and Flatpak DSH profile idempotently.
- Reuse the server's root validation and keep all initialization logic isolated from MCP protocol handling.
- Preserve unrelated DSH configuration, comments, and formatting in profile patches.
- Handle the Flatpak sandbox explicitly: standalone bundle copy, bundled runtime launch, narrow filesystem grants, and restart guidance.
- Provide one copy-paste DeepSeek Harness prompt plus the complete MCP handbook with catalog-verified examples.

**Non-Goals:**

- No MCP protocol, tool/resource/prompt, OpenMCP catalog, notebook format, or runtime behavior changes.
- No configuration of other MCP clients (including OpenCode) and no attempt to import their server lists.
- No interactive prompts, global DSH file discovery beyond the documented homes, or automatic creation of missing DSH profiles.
- No broad `--filesystem=home` Flatpak grant; only the requested canonical notebook roots are exposed.
- No new dependencies; reuse `yaml`, Node built-ins, and the existing MCP error types.

## Decisions

### Separate CLI parsing from initializer planning and execution

`src/mcp/cli.ts` adds an `initClient` option for `--init <client>` / `--init=<client>` and keeps validation of conflicting utility flags there. `src/mcp/index.ts` branches to the initializer before server startup when `initClient` is present. A new `src/mcp/dsh-init.ts` module owns:

1. **Preflight**: validate notebook roots through an exported helper shared with `AuthorizedRoots`, discover DSH homes/profiles, read and parse every target patch, and compute every generated row and file payload in memory.
2. **Apply**: copy the Flatpak bundle and ensure Flatpak permissions, then atomically write changed profile patches.
3. **Report**: return a structured summary of updated profiles, copied bundles, permission changes, and whether DSH must restart.

The initializer accepts injectable environment/home/Flatpak runner inputs (defaulting to process values) so unit tests can exercise native and Flatpak flows without requiring Flatpak; the Flatpak runner receives the injected environment and never falls through to the host's real Flatpak overrides during tests.

```mermaid
classDiagram
  class CliOptions {
    +notebooks: string[]
    +initClient: string | null
  }
  class DshInitializer {
    +plan(input: InitInput): InitPlan
    +apply(plan: InitPlan): InitSummary
  }
  class TargetDiscovery {
    +discover(home: string, env: Env): DshTarget[]
  }
  class PatchEditor {
    +upsertServerRow(source: string, row: ServerRow): string
  }
  class RootValidator {
    <<reused>>
    +validateNotebookRoot(path: string): CanonicalRoot
  }
  class FlatpakAdapter {
    +hasFilesystem(path: string): boolean
    +grantFilesystem(path: string): void
  }
  class AtomicWriter {
    +writeIfChanged(path: string, content: string): boolean
  }
  CliOptions --> DshInitializer
  DshInitializer --> TargetDiscovery
  DshInitializer --> PatchEditor
  DshInitializer --> RootValidator
  DshInitializer --> FlatpakAdapter
  DshInitializer --> AtomicWriter
```

SOLID boundaries keep parsing, discovery, YAML editing, platform side effects, and file writes independently testable. DRY comes from reusing root validation and one row builder for every target; KISS keeps the command single-shot with deterministic output and no daemon/state.

### Discovery rules

- Native home: `$DSH_HOME` when set (non-empty), otherwise `$HOME/.dsh`.
- Flatpak desktop home: `$HOME/.var/app/com.deepseek.harness/data/dsh` when it exists.
- Profiles: sorted directories directly under `<home>/profiles` containing `cordis.patch.yml`. When the Flatpak app is installed (`flatpak info com.deepseek.harness` succeeds) but no Flatpak profile exists yet, discovery adds a synthetic `desktop` profile target whose patch file is created during apply; DSH's own first-launch initializer keeps that existing patch and creates its manifest, workspace file, and root config. Zero native targets and no installed Flatpak app is an error.
- Flatpak targets are identified by the home being the Flatpak desktop home, not by inspecting the profile contents.
- Tests may override `HOME`, `DSH_HOME`, and the Flatpak runner, avoiding global machine discovery; the fake Flatpak adapter reports installation state without invoking the host CLI.
- When initialization creates the Flatpak profile before first launch, the summary says to start DSH (there is no running profile to restart); when an existing profile's permissions change, the summary requires a restart.

### Row generation and patch preservation

One row builder emits:

```yaml
id: mcp-server-cartapacio
name: '@deepseek-ai/dsh-mcp-manager/server'
config:
  serverName: cartapacio
  transport: stdio
  command: <absolute Node or /app/main/deepseek-harness>
  args: [<entry or copied bundle>, --notebook, <canonical root>, ...]
  env: { ELECTRON_RUN_AS_NODE: '1' } # Flatpak only
```

- Native `command` is `process.execPath` and the first arg is the resolved current bundle path (`realpathSync(process.argv[1])`), so it does not depend on `PATH` or the launcher wrapper.
- Flatpak copies the current bundle entry bytes to `<flatpak-dsh-home>/mcp/cartapacio-mcp.mjs` and recursively copies every relative imported module (for example `./chunks/*.js`) to the matching path under `<flatpak-dsh-home>/mcp/`, atomically. Relative imports that escape the build directory or point to missing files fail preflight before any write. Its command is `/app/main/deepseek-harness` with `ELECTRON_RUN_AS_NODE=1`, because the bundled runtime wrapper depends on launcher-only environment variables while Electron-as-Node was verified inside the Flatpak sandbox. The copy tree is visible at the same absolute path inside the sandbox.
- Profile patches are parsed with the existing `yaml` package's `parseDocument` so comments and unrelated nodes survive. The root must be a YAML sequence (or empty/comment-only, treated as an empty sequence). The editor searches top-level patch entries and nested `insert` sequences for the row id; when found it updates the row's `name` and `config` while preserving siblings such as `disabled`, and when absent it appends `- insert: [row]`. Malformed YAML, a non-sequence root, or a profile patch that cannot produce a single unambiguous row fails preflight.
- Every target patch is computed before any write. Writes use a sibling temp file + rename while preserving the existing mode, and skip unchanged content. If a write fails, the previous file remains intact.

### Flatpak permissions and bundle copy

For each Flatpak target, the injectable adapter lists the app's user overrides with `flatpak override --user --show com.deepseek.harness`, evaluates each canonical notebook root against the effective filesystem entries (direct paths, parents, `home`/`host`, and `!` negations), and, when missing, grants it with `flatpak override --user --filesystem=<canonical-root> com.deepseek.harness`. Only explicit roots are granted, never `home` or `host`. Any permission grant marks the summary as requiring a DSH restart; a Flatpak command failure aborts before profile patches are written and reports the failed command. Bundle copying also happens before profile patch writes. Repeated runs skip unchanged copies and already-granted paths.

### Handbook and prompt content

- New `docs/user-guide/mcp.md` is the OS-59 user-facing handbook. It leads with `cartapacio-mcp --init dsh --notebook <path>` and a fenced copy-paste prompt for DeepSeek Harness that instructs the agent to configure the server for a given notebook, verify the setup, and avoid editing notebook files. Manual DSH profile rows and generic stdio client JSON remain as fallback.
- Examples use raw MCP tool/resource/prompt names from the generated `openmcp.json` catalog and DSH's `mcp__cartapacio__<tool>` model-facing naming; tests assert every advertised tool name in the handbook exists in the catalog.
- The page covers authorized folder/`.zip` roots, locking and strict conflicts, Trash confirmation and plugin policy, resources/config behavior, stdio-only/no-network boundaries, and native/Flatpak troubleshooting.
- Links are added from `docs/user-guide.md`, `docs/home.md`, and `docs/installation.md`; `docs/development/mcp-server.md` documents the init architecture briefly; `tmp/masterplan.md` OS-59 scope notes the automatic onboarding expansion; `CHANGELOG.md` records the user-visible command and handbook.

```mermaid
sequenceDiagram
  actor User
  participant CLI as cartapacio-mcp --init dsh
  participant Root as RootValidator
  participant Init as DshInitializer
  participant Patch as PatchEditor
  participant Flat as FlatpakAdapter
  participant FS as Profile patch files
  User->>CLI: --init dsh --notebook <paths>
  CLI->>Root: validate every notebook root
  Root-->>CLI: canonical roots or error (no writes)
  CLI->>Init: plan(env, home, bundlePath)
  Init->>Patch: parse + upsert row for each profile
  Patch-->>Init: new patch contents or malformed error
  Init->>Flat: inspect/grant requested roots
  Flat-->>Init: permission changes / restart flag
  Init->>FS: atomic write copied bundle and changed patches
  CLI-->>User: summary of changed profiles, grants, restart hint
```

## Risks / Trade-offs

- [Flatpak filesystem grants require a DSH restart before the server can read notebook paths] → Print an explicit restart instruction; keep grants per notebook root rather than `home`.
- [DSH profile patch format or runtime path may change in a future DSH release] → Centralize row/path construction in one initializer module, keep manual handbook fallback, and fail with actionable diagnostics if a profile patch is not a sequence.
- [YAML round-tripping may reformat touched nodes] → Parse with `parseDocument`, modify only the Cartapacio row, preserve comments/unrelated nodes, and cover with comment-preservation tests.
- [Process-global paths (`process.argv[1]`, `process.execPath`) can be relative or symlinked] → Resolve the bundle path with `realpathSync` during planning and use the resolved absolute path in generated rows.
- [Multiple DSH installations on one machine could surprise users] → Report every updated profile path and only touch existing DSH homes/profiles; never create a new profile directory.
- [Flatpak override invocation in tests is host-dependent] → Inject the Flatpak adapter and test native and Flatpak flows with fake runners; keep one Linux integration test guarded by the fake executable fixture.

## Migration Plan

1. Ship the additive `--init dsh` flag and new handbook page; existing server invocations and OpenMCP output are unchanged.
2. Users can rerun `--init dsh` after adding or removing notebook roots; the existing `mcp-server-cartapacio` row is updated in place.
3. Rollback removes the row from affected profile patches (or re-runs an older release's configuration), removes the copied Flatpak bundle directory, and optionally revokes the added Flatpak filesystem overrides; notebooks and other DSH settings are never touched.
