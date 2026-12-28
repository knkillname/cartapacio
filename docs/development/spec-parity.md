---
mime: application/x-cartapacio-note
title: Spec Parity Audit
created: 2026-12-27T02:35:00+00:00
updated: 2026-12-28T04:45:00+00:00
tags:
  - documentation
  - development
  - audit
---

# Spec Parity Audit

This checklist records the OS-44 parity walk over every adapted OpenSpec capability: 31 specifications, 297 requirements, and 970 scenarios. Scenario-level automated evidence is tracked separately in [Scenario Coverage](scenario-coverage.md) through `openspec/coverage.yaml`. Each requirement and scenario was checked against its implementation, automated Vitest/TypeScript evidence, and the manual host checks listed in the [Release Checklist](release-checklist.md). Every specification has named automated evidence; host-dependent visual/OS checks remain explicitly recorded as manual verification requirements rather than unexplained gaps.

## Specification coverage

| Specification | Requirements | Scenarios | Automated evidence | Manual / environment check |
| --- | ---: | ---: | --- | --- |
| `app-shell` | 8 | 18 | `tests/electron/ipc-security.test.ts`, `tests/electron/lifecycle.test.ts`, `tests/electron/platform-adapters.test.ts`, `tests/electron/release-packaging.test.ts`, `tests/component/shell.test.ts` | Host desktop launch/close and ldd inspection on Ubuntu 26.04 |
| `code-documentation` | 7 | 13 | `tests/docs.test.ts`, `tests/spikes.test.ts`; `npm run docs:check` TypeDoc warnings-as-errors | Automated flows plus host UI checklist |
| `debian-packaging` | 4 | 13 | `tests/electron/release-packaging.test.ts`, `tests/electron/mcp-stdio.test.ts`; `scripts/build-deb.sh` md5sums + dpkg-shlibdeps; release dry run evidence | Packaged .deb install/removal smoke on Ubuntu 26.04 host |
| `development-environment` | 7 | 10 | `tests/electron/release-readiness.test.ts`; `tests/electron/release-packaging.test.ts`; devcontainer JSON/Dockerfile checks | Devcontainer rebuild and host Wayland/D-Bus session |
| `internationalization` | 12 | 36 | `tests/unit-core/i18n.test.ts`, `tests/unit-core/i18n-tooling.test.ts`, `tests/unit-core/productivity-i18n.test.ts`, `tests/component/appearance-i18n.test.ts`, `tests/electron/locale-adapter.test.ts`, `tests/docs.test.ts` | Host locale data and Orca/dialog visual checks |
| `journal` | 8 | 22 | `tests/component/journal.test.ts`, `tests/unit-core/notebook-core.test.ts`, `tests/electron/notebook-service.test.ts` | Host date-picker/calendar visual checks under Xvfb or GNOME |
| `latex-math` | 9 | 27 | `tests/component/math.test.ts`, `tests/unit-core/document.test.ts`, `tests/docs.test.ts` | Visual typography/contrast/high-contrast inspection |
| `markdown-capabilities` | 8 | 24 | `tests/unit-core/config.test.ts`, `tests/unit-core/document.test.ts`, `tests/component/settings.test.ts`, `tests/docs.test.ts` | Visual generated settings rows/high-contrast inspection |
| `markdown-links` | 15 | 36 | `tests/unit-core/links-tasks.test.ts`, `tests/component/read-view.test.ts`, `tests/electron/notebook-service.test.ts`, `tests/electron/platform-adapters.test.ts`, `tests/electron/ipc-security.test.ts` | Pointer/OS handler and external-launch checks |
| `markdown-notes` | 9 | 29 | `tests/unit-core/note.test.ts`, `tests/fixtures.test.ts`, `tests/electron/node-storage.test.ts` | Automated flows plus host UI checklist |
| `mcp-server` | 12 | 40 | `tests/unit-core/mcp-catalog.test.ts`, `tests/unit-core/mcp-omd.test.ts`, `tests/electron/mcp-roots.test.ts`, `tests/electron/mcp-runtime-service.test.ts`, `tests/electron/mcp-stdio.test.ts`, `tests/electron/mcp-productivity.test.ts` | Node 22+ host and MCP client smoke/stdin EOF checks; no HTTP/network transport |
| `mermaid-diagrams` | 9 | 27 | `tests/component/mermaid.test.ts`, `tests/docs.test.ts` | Automated flows plus host UI checklist |
| `note-editor` | 32 | 111 | `tests/component/editor-save.test.ts`, `tests/component/editor-styling.test.ts`, `tests/component/read-view.test.ts`, `tests/component/shell.test.ts`, `tests/component/trash-recovery.test.ts`, `tests/electron/notebook-service.test.ts` | Interactive focus/scroll/selection/OS dialog checks |
| `note-management` | 11 | 44 | `tests/component/page-management.test.ts`, `tests/component/notebook-ui.test.ts`, `tests/unit-core/notebook-core.test.ts`, `tests/electron/notebook-service.test.ts` | Interactive dialog/context-menu/OS chooser checks |
| `notebook-configuration` | 10 | 44 | `tests/unit-core/config.test.ts`, `tests/unit-core/productivity-layout.test.ts`, `tests/component/settings.test.ts`, `tests/electron/notebook-service.test.ts`, `tests/docs.test.ts` | Automated flows plus host UI checklist |
| `notebook-interface` | 21 | 74 | `tests/component/notebook-ui.test.ts`, `tests/component/shell.test.ts`, `tests/component/location-breadcrumbs.test.ts`, `tests/component/appearance-i18n.test.ts`, `tests/component/settings.test.ts` | Host compositor, keyboard/access-key and responsive-window checks |
| `notebook-performance` | 6 | 18 | `tests/unit-core/search.test.ts`, `tests/electron/jobs.test.ts`, `tests/electron/watcher-reconcile.test.ts`, `tests/electron/notebook-service.test.ts` | Host UI responsiveness and spinner timing observation |
| `notebook-search` | 6 | 24 | `tests/unit-core/search.test.ts`, `tests/component/search-tasks.test.ts`, `tests/component/app-search-tasks.test.ts`, `tests/electron/jobs.test.ts`, `tests/electron/notebook-service.test.ts` | Screen-reader/keyboard interaction and visual placeholder checks |
| `notebook-trash` | 4 | 13 | `tests/unit-core/notebook-core.test.ts`, `tests/unit-core/storage.test.ts`, `tests/component/trash-recovery.test.ts`, `tests/component/resources.test.ts`, `tests/electron/notebook-service.test.ts` | Automated flows plus host UI checklist |
| `notebook-workspace` | 7 | 25 | `tests/unit-core/paths.test.ts`, `tests/unit-core/notebook-core.test.ts`, `tests/component/notebook-ui.test.ts`, `tests/electron/lifecycle.test.ts`, `tests/electron/notebook-service.test.ts` | Automated flows plus host UI checklist |
| `page-information` | 9 | 32 | `tests/unit-core/page-info.test.ts`, `tests/component/properties.test.ts`, `tests/electron/notebook-service.test.ts` | Screen-reader/collapse/high-contrast dialog checks |
| `page-metadata` | 4 | 11 | `tests/unit-core/page-info.test.ts`, `tests/component/properties.test.ts`, `tests/electron/notebook-service.test.ts` | Automated flows plus host UI checklist |
| `page-resources` | 12 | 36 | `tests/unit-core/resources.test.ts`, `tests/component/resources.test.ts`, `tests/component/read-view.test.ts`, `tests/electron/notebook-service.test.ts`, `tests/electron/platform-adapters.test.ts`, `tests/electron/ipc-security.test.ts` | OS opener and image rendering visual checks |
| `page-toc` | 9 | 36 | `tests/component/toc-tables.test.ts`, `tests/unit-core/document.test.ts`, `tests/component/settings.test.ts` | Responsive overlay and keyboard focus/scroll visual checks |
| `productivity-workflow` | 14 | 65 | `tests/unit-core/productivity-layout.test.ts`, `tests/unit-core/productivity-core.test.ts`, `tests/unit-core/productivity-i18n.test.ts`, `tests/component/productivity-store.test.ts`, `tests/component/productivity-ui.test.ts`, `tests/electron/productivity-service.test.ts`, `tests/electron/mcp-productivity.test.ts`, `tests/e2e/app.spec.ts` | Host keyboard/high-contrast/locale visual checks plus GNOME file chooser checks |
| `project-documentation` | 5 | 16 | `tests/docs.test.ts`, `tests/spikes.test.ts` | Docs open in Cartapacio notebook visual check |
| `reading-themes` | 7 | 28 | `tests/unit-core/theme.test.ts`, `tests/unit-core/storage.test.ts`, `tests/component/appearance-i18n.test.ts`, `tests/component/settings.test.ts`, `tests/component/editor-styling.test.ts`, `tests/component/shell.test.ts` | Visual contrast/theme polarity and large-text checks |
| `release-installer` | 10 | 35 | `tests/electron/release-packaging.test.ts`, `tests/electron/mcp-stdio.test.ts`, `tests/unit-core/i18n-tooling.test.ts`, `tests/docs.test.ts` | Host apt install/upgrade/remove and real tag workflow publication |
| `release-readiness` | 4 | 11 | `tests/electron/release-readiness.test.ts`, `tests/electron/release-packaging.test.ts`, `scripts/check-release-metadata.sh` | GitHub Actions hosted run and release publication |
| `shell-plugins` | 8 | 33 | `tests/unit-core/config.test.ts`, `tests/component/settings.test.ts`, `tests/component/location-breadcrumbs.test.ts`, `tests/component/journal.test.ts`, `tests/component/search-tasks.test.ts`, `tests/component/app-search-tasks.test.ts`, `tests/component/notebook-ui.test.ts`, `tests/component/productivity-ui.test.ts` | Visual gating/high-contrast and access-key checks |
| `task-tracking` | 10 | 19 | `tests/unit-core/links-tasks.test.ts`, `tests/unit-core/document.test.ts`, `tests/component/search-tasks.test.ts`, `tests/component/app-search-tasks.test.ts`, `tests/component/read-view.test.ts`, `tests/electron/notebook-service.test.ts` | Screen-reader/keyboard checkbox checks |

## Audit notes and fixes

- Packaging parity audit found that `scripts/build-deb.sh` did not write `DEBIAN/md5sums` and used only a static `Depends` list, and that the production main-process build externalized npm runtime packages not present in `resources/app`. The final refactor pass now bundles main/preload runtime npm dependencies into the Electron Vite build (guarded by a packaging test checking built imports), computes `md5sums` for every installed file, runs `dpkg-shlibdeps` on the real Electron binary when it is an ELF executable (merging computed dependencies with the declared Ubuntu 26.04 runtime packages while preserving fixture stub support), requires shipped locale catalogs and `LICENSE` before packaging, and tests arm64 output plus missing-input rejection. The local dry run installed the resulting tarball under a temporary prefix and launched the packaged binary under Xvfb successfully.
- Added the Playwright Electron E2E configuration and smoke suite (`tests/e2e/app.spec.ts`) covering sandboxed startup, notebook open, Read/Edit mode controls, Table rendering, Preferences dialog dismissal, and preload-only privileged access. `npm run test:e2e` builds the production bundles and runs under `xvfb-run -a` on headless hosts.
- Updated the devcontainer to install both required development CLIs (`opencode` and `openspec`) on `PATH`, expose host Wayland/X11 and runtime-directory session mounts, and request software rendering when no GPU is available.
- The documentation notebook rewrite (`OS-43`) and this audit keep all relative links, front matter timestamps, live examples, and README entry points validated by `tests/docs.test.ts`.

- Productivity plugin parity audit (`add-productivity-plugin`) added a default-disabled first-party notebook plugin with localized layout suggestions for all six interface languages, explicit format-preserving path configuration, editor-coordinated capture, destination-first clarification, portable Markdown metadata, situational views, resumable app-local review state, accessibility/localization coverage, and read-only/capture MCP tools with a proposal-only prompt.
- MCP parity audit (`add-mcp-server-and-openmcp`) added the local stdio `cartapacio-mcp` package (`@modelcontextprotocol/sdk` + Ajv), the shared pure catalog and generated `openmcp.json` validated offline against the vendored OpenMCP 1.0.0 schema, multi-workspace headless `NotebookService` mode (`persistGuiState: false`), explicit authorized roots, full tool/resource/prompt coverage, release tarball/installer/Debian packaging with Node 22+ launcher checks and `nodejs` dependency, and automated stdio CRUD/security/EOF and unpacked-release launcher tests.

## Manual and platform limitations

- **Ubuntu 26.04 GNOME host UI:** the verification container is headless, so compositor focus, screen-reader announcements, native file choosers, OS opener launch, window resizing at 1024×600, and high-contrast/large-text visual checks remain a recorded pre-announcement host task in the [Release Checklist](release-checklist.md) and [Manual UI Verification](manual-ui-verification.md). Automated component/host/IPC/E2E tests cover the underlying logic and DOM states.
- **Locale host data:** all five shipped catalogs are complete and automated `Intl`/catalog tests pass; hosts without `es`/`fr`/`de`/`pt_BR`/`it` locale data must complete the manual date/calendar/file-size and installer-output checks from [Locale Verification](locale-verification.md) before announcement.
- **macOS development target:** Cartapacio uses the same Electron + Vue + TypeScript codebase on macOS, with `app.getPath` storage roots and no Linux `gsettings` subprocess (covered by platform adapter/storage tests). macOS launch, menu, signing/notarization, and release packaging were not run in this Linux workspace and remain secondary development-target limitations; Ubuntu 26.04 is the only release target for 1.0.
- **Browser and Android adapters:** intentionally not implemented in 1.0. They are conditional post-1.0 portability changes (OS-45/OS-46) requiring separate OpenSpec proposals and capability-negotiated degraded storage/watcher guarantees.
- **Hosted CI and package installation:** GitHub-hosted workflow execution, tag publication, and system-wide `apt install`/`remove` smoke checks require a hosted Ubuntu 26.04 runner/desktop and are not performed inside this container. Local dry-run packaging, checksum verification, `.deb` metadata/contents/checksum extraction, metadata guards, and prefix installer/update flows are automated and recorded in the release checklist.
- **Devcontainer and CI image rebuild:** Docker is not available in this workspace; the `.devcontainer` configuration and Dockerfile are validated statically by `tests/electron/release-readiness.test.ts`, and a clean devcontainer rebuild on Ubuntu 26.04 remains a host/CI validation step.
- **Documentation coverage enforcement:** TypeDoc runs with warnings treated as errors for invalid links and generation failures, and all new/changed modules carry TSDoc overviews. Enabling TypeDoc's `notDocumented` warning as a hard gate is deferred because pre-existing optional exported constants/interfaces include legacy partial TSDoc entries; this is tracked as documentation hardening rather than a runtime parity gap.

## Result

- `bash scripts/verify.sh` (formatting, ESLint, `vue-tsc`, 1,000-line limit, Vitest including packaging/docs/release tests, production build, TypeDoc, OpenSpec strict validation, i18n catalog check) must pass on the final commit.
- `xvfb-run -a npm run test:e2e` passes the Electron smoke suite.
- `openspec validate --all --strict` reports 31 passing specifications and no active changes after archiving this change.

See also: [Verification](verification.md), [Release Checklist](release-checklist.md), [Manual UI Verification](manual-ui-verification.md), and [Platform Spikes](platform-spikes.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
