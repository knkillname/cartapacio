# Tasks

## 1. Shared MCP catalog and OpenMCP description

- [x] 1.1 Add pinned runtime/validation dependencies for the MCP SDK and JSON Schema validation to `package.json` and `package-lock.json`; verify `npm ci` and `npm run typecheck` succeed.
- [x] 1.2 Implement pure `src/core/mcp/` catalog descriptors, JSON Schemas, argument/result validation, and deterministic OpenMCP 1.0.0 OMD generation for all tools, resources, and prompts; verify focused unit tests in `tests/unit-core/mcp-catalog.test.ts` and `tests/unit-core/mcp-omd.test.ts` pass and core purity checks stay clean.
- [x] 1.3 Vendor the OpenMCP 1.0.0 schema with provenance/license note, generate root `openmcp.json`, and add offline schema-validation/drift tests plus a documented regeneration command; verify `openmcp.json` validates and regenerating it produces no diff.
- [x] 1.4 Add the initial `docs/development/mcp-server.md` architecture/OpenMCP description section and verify `tests/docs.test.ts` passes with valid front matter and links.

## 2. Headless multi-workspace notebook runtime

- [x] 2.1 Refactor the Node notebook service to manage multiple authorized workspaces by opaque ID while preserving existing single-current GUI behavior, adding a `persistGuiState` option that disables recents/last-notebook/last-page writes for MCP, and splitting helpers as needed to stay under 1,000 lines; verify existing service/IPC/component tests and new multi-workspace/headless tests pass.
- [x] 2.2 Implement MCP explicit-root parsing and canonical authorization (`--notebook` repeatable, non-hidden non-symlink readable directory validation, duplicate/invalid rejection, opaque workspace IDs, path containment, GUI-state isolation); verify unit tests cover valid/multiple roots, invalid startup, escaping/symlink rejection, and unchanged XDG GUI state.
- [x] 2.3 Extend `docs/development/mcp-server.md` with the headless runtime/root authorization model and verify documentation links/tests remain valid.

## 3. MCP stdio server and primitives

- [x] 3.1 Add the `src/mcp/index.ts` CLI/protocol host entry, electron-vite `mcp` build output, `npm run mcp` script, and `--help`/`--version`/`--notebook`/`--print-openmcp` parsing using the MCP stdio transport; verify built CLI starts, negotiates, lists capabilities, keeps stdout protocol-pure, rejects malformed requests without exiting, handles EOF cleanly, and makes no network/loopback listener.
- [x] 3.2 Implement and wire read/page CRUD tool dispatchers (`list_notebooks`, `refresh_notebook`, `list_pages`, `read_page`, `search_pages`, `classify_link`, `create_page`, `update_page` with required expected hash, `rename_page`, `move_page`, Trash-backed `delete_page`) with schema/root validation, atomic writes, link rewrites, and conflict errors; verify integration tests against temporary fixture notebooks cover success, optimistic conflict, pending pages, and failure preservation.
- [x] 3.3 Implement metadata/task/journal/resource/Trash/config tool dispatchers (`get_page_properties`, `set_page_tags`, `list_pending_tasks`, `complete_task`, `open_journal`, `journal_calendar`, `list_resources`, inline-data `add_resource`, `rename_resource`, `delete_resource`, `list_trash`, `restore_trash_entry`, confirmation-gated `delete_trash_entry`/`empty_trash`, format-preserving `get_notebook_config`/`update_notebook_config`) and verify tests cover each behavior, collision/confirmation safeguards, no host-path resource input, and unchanged global visual preferences.
- [x] 3.4 Implement MCP notebook/page resources and URI templates (`cartapacio://<workspaceId>` and `cartapacio://<workspaceId>/<path>`) plus prompts `review_pending_tasks`, `summarize_page`, and `organize_notebook`; verify resource list/read/invalid URI and prompt list/get/invalid-argument tests and document the catalog in `docs/development/mcp-server.md`.

## 4. Packaging, installer, and release integration

- [x] 4.1 Extend release staging with the `cartapacio-mcp` launcher and Node 22+ invocation check, update `build-deb.sh` to require/install `/usr/bin/cartapacio-mcp` and declare `nodejs`, and update `install.sh` to validate and atomically install/update the MCP launcher while keeping desktop installation independent of Node; verify packaging/installer tests cover archive/deb contents, dependency metadata, launcher behavior, install/update/rollback, and missing-input rejection.
- [x] 4.2 Update release workflow/README/installation documentation for MCP assets, Node requirement, and client configuration links; verify release-readiness/packaging fixtures and docs link tests pass.
- [x] 4.3 Verify the packaged MCP launcher/bundle smoke path (build output has no external npm runtime imports; `cartapacio-mcp --help` and a minimal stdio initialize/list exchange work from the staged/unpacked release layout).

## 5. Integration verification and parity

- [x] 5.1 Update `docs/development/spec-parity.md` and `tests/spec-parity.test.ts` for the new `mcp-server` capability and modified release packaging/installer capabilities; verify the parity counts/evidence test and documentation notebook validation pass.
- [x] 5.2 Run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `openspec validate --all --strict`, and packaging dry-run checks; verify all commands pass with the MCP server included.

## 6. Documentation update

- [x] 6.1 Review and finalize `docs/development/mcp-server.md`, `docs/installation.md`, `README.md`, `docs/development/platform-spikes.md`, and related docs for the MCP catalog, OpenMCP generation/validation, client configuration examples, root/security model, Node 22+ requirement, and limitations; refresh `updated` timestamps, keep relative links valid, and verify `tests/docs.test.ts` and i18n catalog checks pass.

## 7. Refactor

- [x] 7.1 Simplify the MCP catalog/dispatcher/runtime and packaging helpers without changing behavior, remove duplication, confirm all source files stay within 1,000 lines and core/renderer purity rules, and re-run `bash scripts/verify.sh` and `openspec validate --all --strict` before archiving.
