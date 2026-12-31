# Tasks

## 1. CLI and shared root validation

- [x] 1.1 Extend `src/mcp/cli.ts` to parse `--init <client>` and `--init=<client>`, reject missing clients, conflicting utility flags, and unknown clients, and document `--init dsh` in `CLI_HELP`; verify with CLI parsing unit tests.
- [x] 1.2 Export a reusable canonical root validation helper from `src/mcp/roots.ts` used by both `AuthorizedRoots` and initialization while preserving existing root errors; verify `tests/electron/mcp-roots.test.ts` and new initializer root tests pass.
- [x] 1.3 Branch `src/mcp/index.ts` to run initialization before server startup when `--init` is set so initialization exits without opening stdio transport or requiring MCP input; verify with an integration test spawning `out/main/mcp.js --init dsh` against a temporary DSH profile.

## 2. DeepSeek Harness discovery and profile patch editing

- [x] 2.1 Implement DSH home and profile discovery in `src/mcp/dsh-init.ts` for native (`DSH_HOME` or `~/.dsh`) and Linux Flatpak desktop (`~/.var/app/com.deepseek.harness/data/dsh`) homes, automatically creating the Flatpak desktop profile patch when the installed Flatpak app has never been opened, plus preflight behavior when no DSH installation exists or notebook roots are invalid; verify with temp-directory unit tests including never-opened Flatpak app profiles.
- [x] 2.2 Implement the YAML profile patch upsert for `mcp-server-cartapacio` (`@deepseek-ai/dsh-mcp-manager/server`, `serverName: cartapacio`) using `yaml` `parseDocument`, preserving comments and unrelated entries, rejecting malformed/non-sequence patches and preflight failures before any write, and keeping repeated runs idempotent; verify with unit tests covering native and Flatpak profile patches, reruns, malformed files, and unchanged sibling entries.
- [x] 2.3 Implement atomic file writing with permission preservation and change detection for profile patches and the copied Flatpak bundle; verify failure paths preserve previous files and tests cover unchanged-content skips.

## 3. Native and Flatpak launch configuration

- [x] 3.1 Build native stdio rows using the resolved current Node.js executable and bundled MCP entry path with canonical `--notebook` arguments, and verify generated YAML launches the bundled server against folder and `.zip` roots in tests.
- [x] 3.2 Implement Flatpak target handling: copy the MCP bundle entry to `<flatpak-dsh-home>/mcp/cartapacio-mcp.mjs` and every relative imported chunk to matching paths under `mcp/`, generate the `/app/main/deepseek-harness` + `ELECTRON_RUN_AS_NODE=1` row, inspect Flatpak permissions through the injected environment, grant only requested canonical roots with `flatpak override --user --filesystem=<path> com.deepseek.harness`, and report restart requirements; verify with injected fake Flatpak runner tests, guarded Linux fixture test, and a real built bundle copy test that loads the copied entry.
- [x] 3.3 Implement structured initialization summaries and stderr diagnostics for changed profiles, copied bundles, Flatpak grants, restart guidance, and failures; verify stdout contains no MCP protocol noise and diagnostics name failed paths or commands in tests.

## 4. MCP handbook, prompt, and documentation updates

- [x] 4.1 Add `docs/user-guide/mcp.md` with verified one-command setup for native and Flatpak DSH, a copy-paste one-prompt DeepSeek Harness setup prompt, manual DSH profile and generic stdio client configuration fallback, real catalog-backed tool/resource/prompt examples, folder/`.zip` locking/conflict/Trash/config/plugin behavior, stdio-only security boundaries, and troubleshooting; verify front matter, H1, links, and updated timestamps pass documentation tests.
- [x] 4.2 Add a documentation scenario test validating the handbook's init command, prompt, and advertised tool names against `openmcp.json` and the MCP catalog so examples cannot drift; verify `npm test` passes.
- [x] 4.3 Update `docs/user-guide.md`, `docs/home.md`, `docs/installation.md`, `docs/development/mcp-server.md`, `tmp/masterplan.md` OS-59 scope/outcome wording for automatic onboarding, and `CHANGELOG.md` under Unreleased; verify relative links and documentation notebook tests pass.

## 5. Integration verification and simplification

- [x] 5.1 Run `scripts/verify/verify.sh` and targeted MCP tests, confirm `openmcp.json` is unchanged because no catalog entries changed, and verify `openspec validate --all --strict` passes after resolving any findings.
- [x] 5.2 Refactor the new CLI/initializer code and tests to remove duplication, tighten module boundaries, and simplify preflight/apply flow without changing specified behavior; re-run `scripts/verify/verify.sh` to confirm all strict checks pass.

## Workflow follow-up

- Run the OpenSpec verify-change workflow and resolve every CRITICAL, WARNING, and SUGGESTION finding before archiving.
- Archive the change, commit with the repository author identity, and push.
