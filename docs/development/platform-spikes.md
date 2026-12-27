---
mime: application/x-cartapacio-note
title: Platform Spikes and ADRs
created: 2026-12-26T19:05:00+00:00
updated: 2026-12-27T00:05:00+00:00
tags:
  - documentation
  - development
  - architecture
---

# Platform Spikes and ADRs

This page records the Phase 0 platform decisions that bound the TypeScript rewrite. Each decision names the capability guarantee, fallback, and verification obligation.

## Edit and Read styling implementation

- Decision: Core `buildSourceDocument` now emits semantic source ranges for strict CommonMark plus task markers: line roles for headings (H1–H6 at stable body size), quotes, fenced/indented code blocks, and thematic breaks; subdued `markup` delimiters for heading/strong/emphasis/inline-code/link/quote/fence syntax; inner strong/emphasis/code-span ranges; list/task markers; link label/destination ranges; and exact syntax-token ranges inside supported-language fenced code blocks via `highlightCode`, while unclosed fences/emphasis remain plain source and link offsets keep their existing shape. CodeMirror adapter applies decorations through a `StateField<DecorationSet>` recomputed on doc changes or link-context refresh effects without replacing State/cursor/history; `updateSource` applies classifications, broken links get wavy underline classes, Ctrl/Meta+Click uses `posAtDOM` fallback coords to activate valid links through shared navigation/opener rules and ignores broken links while normal clicks edit; external `setValue` is excluded from undo history and notebook `editorResetToken` recreates editor state on page load/reload/title changes to scope undo history per page. EditView classifies current link destinations through `links:classify` with stale-response guards; a bundled editor stylesheet derives all roles from theme CSS variables (flattened in high contrast) plus Read-view list marker/hanging/deep-heading/code/quote/rule polish. Added core source-range and component tests for decoration roles, exact text preservation, broken/open link behavior, external link activation, internal navigation, undo/redo, refresh state stability, and non-undoable external replacement.

## Mermaid diagrams capability implementation

- Decision: Added pure offline TypeScript Mermaid-to-SVG renderer supporting `flowchart`/`graph`, `sequenceDiagram`, `classDiagram`, and `stateDiagram`/`stateDiagram-v2` headers with capped 4,000-character sources, XML-escaped labels/attributes, layered graph and lifeline layouts, optional edge/message labels, palette-driven background/foreground/border/font sizing, and bounded FIFO cache (64 successes) keyed by source, foreground/background, high-contrast flag, font family, rounded font size, and device scale. `MermaidNode.vue` observes app theme/appearance, root token CSS variables, MutationObserver theme changes, and resize/devicePixelRatio; paints cached SVG into accessible `role=img` wrappers labeled `Mermaid diagram: <type>` with `data-mermaid-key`; renders malformed/unsupported/unsafe diagrams as original fenced code plus `Diagram could not be rendered` notice without affecting surrounding content; no files are written beside notes. `ReadView` supplies active `mermaidEnabled` in ReadContext and `MarkdownNode` recognizes trimmed case-insensitive `mermaid` fences only while enabled, falling back to ordinary code blocks when disabled or for other languages; Edit view source remains untouched. Added Mermaid styles, POTFILES entry, and component/renderer tests covering flow/sequence/class/state rendering, escaping, malformed/unsupported/size fallbacks, capability toggling, cache reuse, and edit/theme/high-contrast/typography/font refreshes.

## LaTeX Math capability implementation

- Decision: Read view enables math parsing only while the `math` capability is in active features; core `parseMarkdown` normalizes standalone same-line `$$...$$` paragraphs to block `math` nodes and marks inline display markers while leaving `$...$` inline math, code spans/blocks, and escaped dollars unaffected. Added an offline bundled KaTeX renderer (`katex.renderToString`, `throwOnError:true`, `trust:false`, HTML+MathML output) with a cache keyed by TeX source, display mode, theme foreground, rounded effective font size, and device scale; successful outputs reuse cached HTML, malformed TeX returns literal-source fallback notices via existing localized catalog templates without caching. `MathNode.vue` paints cached output into `role="math"` elements with TeX `aria-label`, inline body-scale/display 1.15× sizing, theme-inherited color, centered constrained display blocks with horizontal overflow, no focus trapping, and environment refresh through app appearance state, root CSS variables, MutationObserver, and resize/devicePixelRatio. Malformed/unsafe formulas keep surrounding paragraphs/links/formatting intact and never create executable links or images; capability toggles re-render literal source vs typeset formulas live without note changes. Added `katex` dependency, bundled KaTeX CSS/fonts, math styles, core parser normalization tests, and component tests for rendering, accessibility, fallback, cache invalidation, theme/scale refresh, and capability toggling.

## Tables and Table of Contents capability implementation

- Decision: Markdown rendering now wraps GFM table AST nodes in `.cp-table-wrap` horizontal-scroll containers with semantic `table`/`thead`/`th scope=col`/`tbody`/`td` cells and recursive inline Markdown; the existing active-feature `tables` parser gate leaves pipe syntax as plain paragraph text when disabled. Added `useTocStore` deriving non-empty headings from the active Read-view body (respecting active table parsing), computing `available`/`panelVisible` transiently from capability/Read-view/headings while storing user visibility in persisted `tocOpen`, and loading/persisting through new `app:get-toc-open`/`app:set-toc-open` handlers backed by the shared app state file (default visible, immediate writes). `ReadView` annotates heading ordinals matching core `collectHeadings` so duplicate headings get distinct `data-heading-ordinal`/id focus targets; `TocPanel` lists entries with level indentation and accessible `${text}, level ${n}` labels, activating scroll/focus on the matching heading without changing selection/history. Header toggle exposes `Table of Contents`, `(F9)` tooltip, pressed state; AppShell contents slot renders the independently scrolling panel with existing ≤900px overlay/≤720px compact behavior. TOC is hidden and F9 inert in Edit, Resources, Tasks, pages without headings, or when `toc` is disabled, restoring stored visibility automatically; tests cover table layout/gating, duplicate heading navigation/focus, F9 persistence, startup persisted state, and transient hiding.

## Properties dialog and Page Information implementation

- Decision: Pure core `computePageInformation` derives Page Information in memory from current page files: distinct backlinks sorted by case-insensitive title/path using shared link classification (including implicit pending-directory links, excluding self/external/broken/escaping/images/invalid notes), outgoing See Also targets in first-appearance order, Related Pages ranked by shared distinct tag count then title ignoring bad tag shapes, and structured facts (title/path/tags/created/updated/headings/word count from body whitespace). Core `updatePageTags` normalizes trimmed unique tags, preserves body/unknown metadata/created on atomic save with refreshed `updated`, refuses non-list tag shapes untouched, and materializes pending pages on first tag add with managed front matter/mime. Host operations `pages:properties`/`pages:save-tags` compute without writing, suppress watcher echoes, refresh snapshots/permissions errors, and return updated properties; `PropertiesDto`/`PageInformationDto` models added to shared app types. Renderer `usePropertiesStore` flushes edits before load, manages dialog/error/saving state, saves/removes tokens, refreshes active page/snapshot, and activates link entries through normal navigation; `PropertiesDialog` provides focused tag entry with Enter/comma commit, removable token chips with accessible labels, disabled immutable state for unsupported tags, read-only Created/Updated rows, capability-gated collapsible Page Information group/sections/facts/empty states, inline save errors, and Esc/Close dismissal. Header Page Menu and sidebar context Properties open the dialog for the targeted page without changing selection; tests cover core derivation/tags/pending/malformed handling, service persistence/shape safety, and component focus/keyboard/collapse/add-remove/errors/navigation.

## Journal UI and sidebar calendar implementation

- Decision: `useJournalStore` owns sidebar calendar view/month/marks state, resets on workspace switch or journal plugin disable, refreshes marks on notebook generation changes, and opens/creates journal entries through `journal:open` after flushing pending edits. Existing notes open in Read, newly created notes open in Edit with date title/managed front matter; successes apply snapshots/open through normal navigation while failures toast and keep the current page; invalid/ignored configured journal folders show a brief toast and fall back to `Journal` via service settings. Added reusable locale-aware Monday-start `MonthCalendar` (Intl month/weekday labels from active locale, previous/next navigation, entry marks with non-color `●` + bold + `has entry`/`no entry` accessible labels, selected state, arrow/Home/End focus navigation), sidebar `JournalCalendar` replacing the page tree while keeping calendar view after opening days, and `JournalDateDialog` (initial focus on selected calendar day, Cancel before Open, Esc cancel, Return on a calendar day opens selected date, marks loaded from `journal:calendar`). App wires Today’s Journal (`Ctrl+J` gated by plugin), Journal for Date dialog, sidebar header toggle, and restores page tree when plugin disabled; MainMenu journal entries stay plugin-gated. Tests cover configured and ignored folder fallback service behavior, existing-entry unchanged opening, today create/edit/read flows, calendar marks/month nav/day selection, dialog focus/Esc/Cancel/Return, plugin disable, and failure toast/state retention.

## Trash and recovery dialog implementation

- Decision: `useTrashStore` loads `trash:list` into deterministic newest-first entries, manages dialog/error/loading state, restores through `trash:restore` applying refreshed snapshots and surfacing collision errors without dropping entries, and permanently deletes/empties via IPC. `TrashDialog` lists kind/label/notebook/path/deletion time with accessible row labels and Restore/Delete actions, empty/loading/error states, Close and Empty Trash footer, while `ConfirmDialog` enforces HIG destructive confirmation (Cancel first with autofocus, destructive specific verb not Return-bound, Esc cancel). Main menu Trash opens the dialog; RecoveryDialog localizes title/actions and continues to integrate with the startup recovery banner Review flow. Host `restoreTrashEntry` suppresses watcher paths and maps page restore collisions to structured `already-exists` errors while keeping the occupying file and trash entry intact; tests cover trash ordering, collision rejection, confirm/cancel/Esc flows, permanent delete/empty, and recovery banner restore/discard integration.

## Resource Explorer and resource trash implementation

- Decision: Core `notebook/resources` owns page-bundle resources: recursive listing excludes hidden/symlink/ignored entries and direct subpage trees/content files while preserving nested bundle-relative paths, collision-safe Add uses `writeExclusive` with `name-N.ext` candidates and materializes pending pages first, Rename validates a single segment without overwrite, and exact bytes snapshot/remove supports trash-first deletion. `TrashStore.persistResource` stores resource entries and `restoreTrashEntry` restores exact resource bytes exclusively, rejects occupied targets, removes the trash entry, and refreshes the snapshot. Host resource operations rewrite referencing Markdown via `rewriteAssetLinks` and suppress watcher echoes; handlers expose validated list/add/rename/delete with main native multi-file chooser hook. Renderer `useResourcesStore`/`ResourcesView`/`RenameResourceDialog` implement the temporary Resources mode with header toggle, grid/list presentations, asset-protocol thumbnails with icon fallback, accessible open/rename/delete actions, inline rename errors, Delete toast Undo through trash restore, empty/loading placeholders, and standard handler opening with error feedback. Header visibility now follows contextual policy: global Back/Forward/New Page/Search in Read/Resources/Tasks, page menu/Resources/Edit on Read/Resources, Tasks hidden in Resources, Resources/Edit hidden in Edit with Done-only mode, and navigation leaves Resources. Added core resource ownership tests, service add/rename/rewrite/trash/collision tests, and store/App component tests.

## MVP theme/appearance and i18n wiring implementation

- Decision: Pinia app store owns color-theme/system-appearance state: `initializeAppearance` requests `app:get-appearance` and applies tokens, `handleAppearanceChanged` consumes preload `appearance:changed` events, and `setColorTheme` applies immediately. `applyThemeToDocument` derives named theme polarity independent of system appearance so named dark/light themes switch chrome polarity, honors optional runtime foreground/background/accent colors for Automatic, applies shared core palette/typography CSS variables, and sets `data-theme`/`data-polarity`/`data-high-contrast` plus `color-scheme`; Read view content area receives the active page background. Appearance adapter now carries optional accent/foreground/background. Renderer i18n runtime initializes before Vue mount via async bootstrap: bundled source PO catalogs are parsed by pure core `parsePoCatalog` for direct renderer imports (no per-label IPC), while host `app:get-locale` returns compiled JSON catalog/override loaded from `CARTAPACIO_LOCALEDIR` (when set) or development/packaged locale directories, with ordered `LANGUAGE`/`LC_ALL`/`LC_MESSAGES`/`LANG` locale candidates and English fallback. Main loads the same locale adapter for native dialog title/button strings, and renderer shell/search/tasks/menu strings already present in catalogs use reactive `t`/`tn` helpers. Added locale directory/catalog adapter tests, PO/JSON/runtime tests, appearance event tests, and translated component tests.

## MVP search and tasks UI implementation

- Decision: Notebook store adds `contentView` (`content`/`search`/`tasks`) with pre-search return view and automatic leave-from-Tasks when `tasks-explorer` is removed from `activePlugins`; opening any page returns to content view. New `useSearchStore` owns debounced (80 ms) queries, monotonic generation/requestId correlation, bridge cancellation of superseded/closed jobs, incremental batch merging sorted by core `compareSearchResults`, snapshot-generation refresh while active, and `open()` that flushes Edit first so failed saves keep Edit open; stale batches/done events and late start responses are discarded/cancelled. `useTasksStore` collects pending tasks via `tasks:collect`, removes rows only after successful `tasks:complete` (failure toasts and resets checkbox), opens source notes through normal navigation, and reloads on snapshot generation changes. Added HIG `SearchBar` (focused entry, clear/close, Escape), `SearchView` guide/searching/`No Results` placeholders plus accessible streaming `listbox` options with Arrow/Home/End/Return activation, `TasksView` accessible checkboxes and source-note rows/empty placeholder, header `Search Pages`/`Tasks` toggles with `aria-pressed`, Ctrl+F policy, and App search event routing. Tests cover streaming ordering, stale/cancel/close restoration, snapshot refresh, Edit-flush safety, task completion/failure/plugin gating, and service search/task collection with ignored folders.

## MVP page management UI and mutation implementation

- Decision: Added reusable `ContextMenu` (teleported fixed menu with roving focus, arrow/Home/End/Escape/outside-pointer handling, destructive styling), `RenamePageDialog` and `MovePageDialog` with Cancel-first footer order, initial focus, Enter submit, inline errors, and destination list excluding the target/descendants. Notebook store `applyPageMutation` centralizes snapshot refresh, active-page/descendant path remapping via core `remapPath`, navigation-history remap, ancestor expansion, and editor reload with view mode preserved; `renamePage`/`movePage` return inline error strings, `deletePage` clears open deleted pages and completes snapshots, `restoreDeleted` restores Undo snapshots. App wires sidebar row context menus (New Subpage/Rename/Move/Properties/Delete), Read-only header Page Menu (Move/Properties/Delete), flush-before-context-action guard, and persistent Trash-backed Delete toast with Undo. Service tests verify byte-preserving link rewrites in referencing notes across rename and move, plus force-recreate and trash restore.

## MVP Edit view, explicit save, conflicts, and recovery implementation

- Decision: Edit view uses a CodeMirror 6 adapter with line wrapping, line numbers, per-page state/history (Mod-z/Mod-Shift-z), and CSS-variable monospace styling; inline title field commits on Return/blur via explicit body save + `pages:rename` (preserving body/rewriting links/remapping active/history paths), Escape reverts and suppresses blur, collisions show inline error with focus return, empty title shows placeholder; pending/missing drafts commit titles in memory only and still materialize only on modified save. Notebook store tracks content-based dirty state, explicit `savePage`, flush-before-navigation/Back/Forward/close/quit guard, Retry banner on failures, conflict dialog (Cancel first, Reload from Disk, destructive Overwrite/Recreate, non-note no-overwrite) with persistent conflict banner after Cancel, mode toggle Done/Edit with Done-only editing header, and debounced crash-recovery snapshot capture/list/restore/discard with startup Review banner/dialog. Service save result includes timestamps and supports force recreate with exclusive write; tests cover explicit save, dirty revert, failure blocking navigation/retry, conflict choices, title commit/collision/revert, draft title memory-only, recovery restore/discard, and dialog button variants.

## MVP Read view, links, images, and history implementation

- Decision: `ReadView`/recursive `MarkdownNode` render shared mdast without `v-html`: baseline CommonMark headings/paragraphs/emphasis (non-italic)/strong/code spans/blocks with lossless syntax roles, lists with ☒/☑ task markers, blockquotes, rules, links with available/broken wavy cues and tooltips, local images via validated `cartapacio-asset://<workspace>/<path>` protocol with alt fallback and no remote fetching, raw HTML as escaped text, and basic table fallback. Notebook store classifies link/image destinations through `links:classify`, dispatches link actions (page, pending/missing draft with label title, asset/external opener, broken-reason toast), maintains bounded `NavigationHistory` with reactive Back/Forward controls and Alt shortcuts, and builds workspace-bound asset URLs; service readPage records last page for content/pending pages; CSP allows the asset protocol only.

## Host notebook service and MVP open/sidebar implementation

- Decision: `NotebookService` is the host authority for app preferences/state, workspace open/new validation, config/diagnostics, reconcile scan + index cache, last-page/initial-page restoration, recent list, watcher refresh, page read/save/conflict, create/rename/move/delete/trash-undo, config updates, journal opening/calendar, recovery, link classification, tasks, and streaming search; IPC handlers expose validated commands. Electron main wires native open/new folder dialogs, watcher, and service. Vue notebook store and App integrate no-notebook illustration/empty placeholders, main menu + recent picker, recursive accessible sidebar tree with pending pages/disclosure/selection/context-menu basics; tests cover service open/new/restore/conflict/trash/config/journal and store/sidebar/placeholder/menu behavior.

## Vue shell and HIG primitives implementation

- Decision: renderer uses Adwaita-inspired CSS tokens/layout/responsive breakpoints/high-contrast overrides; reusable Vue primitives (`AppShell`, `ModalDialog` with focus trap/Esc/focus restore/ARIA, `Banner`, `ToastHost` live region/actions, `SwitchRow`, `TextField`, `PopoverMenu`) provide consistent HIG behavior. Pinia app store holds toasts/modals/appearance/capabilities/spinner; theme adapter applies shared core palette/typography CSS vars and polarity/high-contrast attributes locally; i18n runtime imports shared core catalogs directly with no IPC; shortcut map and access-key allocator live in renderer composables. Happy-dom component tests verify modal focus/escape/restore, toasts/actions, banners, switches/fields, menus, shortcuts, and theme variables.

## Host platform adapters implementation

- Decision: `ElectronThemeProvider` wraps nativeTheme get/subscribe with themeSource polarity mapping and optional Linux-only gsettings text-scale/monitor (never off Linux); `ElectronDialogProvider` maps native folder selections to issued workspace ids; `ElectronOpener` validates external URLs to http/https/mailto and canonical regular non-symlink non-executable notebook assets; `resolveAssetProtocolRequest` serves only workspace-bound image types with raw traversal/encoding checks, canonical containment, nosniff/CSP headers, and no loopback server; platform capabilities report XDG/XDG-cache/app-data and security/theme support. Main wires appearance events, opener IPC routes, utilityProcess runner availability, privileged cartapacio-asset protocol, and capabilities.

## Job runner and persistent index cache implementation

- Decision: core index-cache helpers persist versioned index snapshots under app cache atomically and treat missing/corrupt/unknown data as rebuild triggers. Job core executes reconcile/scan, streaming search batches, and pending task collection with cancellation checks; InlineJobRunner, WorkerThreadJobRunner (fresh worker per job, crash isolation, cancel/terminate), and ElectronJobRunner (utilityProcess when available, worker_threads fallback) share requestId/batch/result/error protocol. electron-vite builds separate `out/main/worker.js` entry; tests cover cache corruption, batch streaming, cancellation, worker crash/restart, and utility fallback.

## Watcher and reconcile implementation

- Decision: `NodeFileWatcher` watches each workspace root and subdirectories via fs.watch, filters hidden/temp entries, classifies created/changed/deleted using a known-file set, coalesces batches after debounce, supports own-write suppression windows, and cleans up watchers on unsubscribe. Core `reconcileNotebook` rescans via StorageAdapter, rebuilds normalized search index entries with hashes/stats, reuses unchanged entries, and reports update/reuse counts; real temp-dir tests verify external create/change/delete, suppression, and index refresh.

## Node storage adapter and atomic save implementation

- Decision: `NodeStorageAdapter` implements the shared StorageAdapter contract over a real root: lstat-based entry kinds, bounded reads, strict full reads, SHA-256 baselines, exclusive first save via sibling temp + hard link, atomic overwrite via sibling temp + mode preservation + fsync file/parent + rename, created-parent cleanup on failure, symlink/traversal containment rejection, directory rename/copy/remove-tree. `NodePlatformPaths` preserves Linux XDG config/state/data/cache paths and maps macOS/other roots to userData/cache roots, creating app dirs lazily. Shared storage contract suite passes against the Node adapter.

## IPC, preload, and security boundary implementation

- Decision: shared `core/model/ipc.ts` defines allowed invoke channels, event types, request/response envelopes, and `CartapacioBridge`. `IpcRouter` validates payloads per channel, authorizes opaque workspace IDs via `WorkspaceRegistry`, returns correlated structured errors, routes cancellation hooks, and emits typed events. Preload exposes an allowlisted contextBridge API (`request`, `cancel`, `onEvent`, lifecycle hooks) only. `security.ts` validates external URLs to http/https/mailto without control/whitespace/credentials, and denies navigation, window-open, webview attachment, and permission requests on windows/sessions.

## Electron lifecycle and window implementation

- Decision: `src/electron/main/lifecycle.ts` provides testable CLI folder path validation (existing non-hidden non-symlink directory), ordered second-instance open queue, close/flush coordinator that blocks close until renderer flush resolution, and debounced/clamped window-state tracker (1024×680 default, 320..16384, maximized only). Main entry uses single-instance lock, sandboxed native-frame BrowserWindow, before-quit/window-close handshake, state.conf read/write preserving app state fields, and preload lifecycle events.

## Search, index, and job contract implementation

- Decision: `src/core/search` implements accent/case folding, exact substring and bounded approximate word matching, title/body ranking with deterministic ties, single-line Unicode-safe snippets, incremental 24-page batches with cancellation, and a final sorted result helper. Versioned JSON index snapshots live under app cache outside notebooks, validate shape/version, reuse unchanged stat/hash entries, and reconcile updates; job registry tracks monotonic request ids, cancellation, and stale completion rejection. Pure 1,000-page stress test records timings.

## Links, tasks, and location core implementation

- Decision: `src/core/links` provides one async link classifier/action map (pages, pending drafts, missing drafts, assets, external allowlist, ignored/escaping/symlink/unsupported broken reasons), bounded navigation history with page-move remapping, relative path computation, and byte-preserving destination rewrites for moved pages/bundles/assets. `src/core/tasks` extracts/collects/completes exact task markers through atomic saves; `location` collects pending/existing targets and ranks accent/case-tolerant suggestions using shared normalization.

## Notebook scan and page core implementation

- Decision: `src/core/notebook` implements slug/segment/unnamed/display-title/ordering helpers, cancellable marker-aware scanning through `StorageAdapter` (bundles, pending ancestors, ignored/hidden/symlink exclusion, deterministic sorting), named/untitled/template creation, rename/move/delete snapshot/restore, draft materialization, journal path/open-or-create, Monday-start calendar grids and entry-day checks, and initial-page/namesake/configured-page/template resolution.

## i18n runtime and catalog tooling implementation

- Decision: `src/core/i18n` implements safe gettext lookup/fallback, positional printf formatting, a non-eval plural-forms evaluator (including multi-category rules), locale normalization, and mnemonic stripping/allocation. `scripts/i18n.mjs`/`scripts/i18n.sh` implement check/extract/compile/desktop for TS/Vue/shell/desktop sources with source-only catalog rules and compiled output only in ignored directories.

## Theme and typography implementation

- Decision: `src/core/theme` ports RGB/WCAG contrast math, fifteen theme specs/aliases/polarity, Automatic/named/high-contrast palette derivation, broken-link/task/syntax role contrast enforcement, typography scales/spacing, and pure CSS custom-property generation (`--cp-*`). Renderer imports these tokens directly with no IPC.

## Storage formats implementation

- Decision: `src/core/storage` owns pure percent path/byte codec, FNV-1a snapshot keys, preferences v1→v2 migration/serialization, state v1→v2/recent/prune helpers, recovery snapshot v1 bytes, and trash metadata v1/planning. Golden fixture round-trips verify Linux XDG compatibility formats.

## Config and feature registry implementation

- Decision: `src/core/config` parses and validates `cartapacio.toml` per key with structured diagnostics, path normalization/ignored-folder matching, default template, and comment-preserving line-based edits. `src/core/features` provides static first-party capability/plugin descriptors, validation, requested preferences, resolved sets, and notebook override settings resolution.

## Document model implementation

- Decision: `src/core/document` now implements the pure note codec (YAML Document API, 64 KiB header cap, marker/managed validation, tags, baseline conflict classification), strict CommonMark mdast parsing with baseline task lists and gated table/math extensions, preview/source models, and lossless syntax tokenization. Golden fixture and parser tests run in Vitest.

## Core foundation and contract harness

- Decision: isomorphic core types/path helpers live under `src/core/model`, adapter ports under `src/core/ports`, and a reusable `StorageAdapter` contract harness under `tests/contract` with an in-memory reference adapter. Core `RelPath` values reject empty, absolute, hidden, traversal, NUL, and backslash paths and are validated at adapter boundaries.

## Storage, atomic writes, and containment

- Decision: Electron uses a Node `StorageAdapter` rooted at the notebook folder and platform app directories. Linux keeps XDG paths and file formats; macOS uses `app.getPath` roots; future browser/Android adapters map platform handles to virtual relative paths.
- Writes use sibling temp files, exclusive creation, mode preservation for overwrites, file fsync, atomic rename, parent-directory fsync, and failure cleanup. Existing-note overwrites first compare a SHA-256 baseline plus size/mtime and reject symlink or non-note targets.
- Capability flags declare `atomicRename`, `fsyncFile`, `fsyncDir`, `preserveMode`, `symlinks`, `exclusiveCreate`, `moveDirectory`, and `contentHash`. Browser and SAF providers are expected to declare missing guarantees; the core never assumes them.

## Watcher, reconcile, and persistent index

- Decision: Electron uses a debounced recursive watcher with own-write echo suppression and overflow fallback to full reconcile. External changes update the page tree/index/search and reload clean open pages; dirty editor content is preserved and conflicts appear only on explicit save.
- A versioned disposable index snapshot lives in the platform cache directory outside notebooks. It stores compact page metadata and normalized search text, is atomically flushed, validated on load, and rebuilt when corrupt or incompatible. It is never the source of truth.

## Job isolation, cancellation, and serialization

- Decision: Electron runs long-lived index/search/scan/tasks work in `utilityProcess` with a `worker_threads` fallback; the renderer uses Web Workers for parsing. Jobs carry `requestId`, support cancellation, emit compact batches, and retain index state in the job process to minimize structured-clone traffic.
- Workers are trusted compute for bundled first-party code. They are not a security boundary for third-party plugins; Cartapacio has no third-party plugin runtime.

## Electron lifecycle, security, protocol, and sandbox

- Decision: Single-instance lock forwards argv folder paths; `before-quit`/window-close performs a renderer flush handshake and blocks close on failure; window state saves size/maximized only. Appearance events flow `nativeTheme` (plus optional Linux-only `gsettings`) through the host adapter and preload bridge to Pinia.
- Security baseline: `contextIsolation`, `sandbox`, no `nodeIntegration`, typed preload IPC with schema and workspace authorization, CSP with `connect-src 'none'`, navigation/window-open/permission denial, hardened fuses, no local HTTP loopback server.
- External openers allow `http`, `https`, and `mailto` only; `openPath` accepts canonical regular non-symlink assets and denies executables/launchers. Custom asset protocol resolves canonical roots, rejects hidden/traversal/symlink components, and serves supported images only.
- Ubuntu 26.04 Electron sandbox packaging may need an AppArmor profile or root-owned setuid helper; release packaging must test and declare it. macOS is a development target first; no Linux `gsettings` subprocess runs on macOS.

## Markdown, editor, TOML, YAML, and rendering performance

- Decision: strict micromark/mdast with selective task/table/math extensions; no full GFM autolink/strikethrough. Link rewrite uses source offsets and byte-preserving reverse replacements verified by golden fixtures.
- CodeMirror 6 decorations are derived from the shared source model without rewriting text; Read view parses in a Web Worker, memoizes blocks, and lazy-renders sanitized MathJax SVG and Mermaid with `securityLevel: 'strict'` under strict CSP.
- YAML uses the Document API with strict managed-field validation and golden serialization comparisons. TOML parsing/edit plans preserve comments, formatting, unknown keys, and atomic write behavior verified by golden tests.

## Browser and Android capability limits

- The browser adapter (File System Access + IndexedDB + matchMedia + polling) cannot guarantee POSIX atomic rename/fsync/mode/symlink behavior or reliable background watchers.
- Android Capacitor/SAF has provider-dependent rename/atomicity and no POSIX symlink semantics. Both adapters are future degraded modes behind the same ports and require separate OpenSpec changes before implementation.

See also: [Development](../development.md), [Verification](verification.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
