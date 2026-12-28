# Design

## Context

See `proposal.md` and `specs/productivity-workflow/spec.md` for motivation and behavior. Cartapacio already provides an isomorphic core with note/body preservation, atomic storage ports, path validation, scanning, task parsing, format-preserving configuration edits, a static first-party shell plugin registry, a sandboxed Vue renderer, and a shared MCP catalog/runtime. The new workflow must reuse those facilities rather than introduce a database, sidecar state, network service, or third-party plugin loader.

The product name is generic and localized. The plugin identifier `productivity`, the frontmatter namespace, the metadata tokens, and the code/spec names are stable and language-neutral; no trademarked workflow name appears in ids, paths, metadata, or user-facing strings. Existing plain Markdown tasks and the `tasks-explorer` plugin remain unchanged.

## Goals / Non-Goals

**Goals:**

- A compiled, opt-in notebook plugin whose views, capture flow, and configuration are derived from ordinary Markdown notes.
- One pure core model for parsing, mutations, projections, and review signals, reused by the desktop host and MCP.
- Explicit localized default layouts for all shipped locales (`en`, `es`, `fr`, `de`, `pt_BR`, `it`) that become fixed configuration once accepted.
- Safe capture and clarification with no data loss, no editor/autosave races, and conflict detection on every mutation.
- Accessible HIG surfaces, localized labels/dates/statuses, and complete `po` catalogs plus glossary coverage for every shipped locale.
- Read-only overview and raw capture through MCP without automatic classification or GUI preference mutation.

**Non-Goals:**

- A full project-management suite, Kanban board, dependency graph, milestone planner, or time tracker.
- Priority scores, streaks, productivity analytics, gamification, or a compulsory top-down goals hierarchy.
- Multi-user collaboration, shared task pools, sync, or remote services.
- External calendar integration, notifications, OS-wide global capture shortcuts, or automatic calendar time-blocking.
- Changing generic task syntax, the existing Tasks Explorer behavior, or Markdown rendering for ordinary notes.
- Loading plugins at runtime or supporting any third-party plugin ABI.

## Decisions

### Plugin identity, activation, and UI surface

- Add `productivity` to the static `SHELL_PLUGINS` registry as `scope: 'notebook'`, `defaultEnabled: false`, `availability: available`.
- Its descriptor label/description use the existing gettext pipeline. The source label is `Productivity`; shipped catalogs translate it as `Productividad`, `Productivité`, `Produktivität`, `Produttività`, and `Produtividade`.
- Gate the main-menu entry, header toggle, capture command/accelerator, settings dialog, store, and `contentView: 'productivity'` on the resolved active plugin set. Disabling the plugin from an open productivity view uses the same view-restoration path as other plugin views and never touches notes. The exact unused in-app accelerator is selected during implementation from the existing shortcut map; no OS-global shortcut is registered.
- The content view uses an internal vertical or side navigation for Inbox, Next actions, Projects, Waiting, Scheduled, Someday, Today, and Review. It follows HIG list/detail patterns and exposes one accessible heading/focus target per section.
- Keep the plugin implementation separate from `tasks-explorer`: `src/core/productivity/` owns parsing/mutations/projections, `src/electron/main/productivity/` owns host orchestration/IPC validation, and `src/renderer/src/components/productivity/` plus `src/renderer/src/stores/productivity.ts` own the UI. This keeps responsibilities single-purpose (SRP), reuses shared core rules (DRY), and avoids inventing a generic plugin framework (KISS).

### Configuration and localized default layouts

`cartapacio.toml` gains a `[productivity]` table with five relative paths:

```toml
[productivity]
inbox = "Productivity/Inbox.md"
actions = "Productivity/Actions.md"
waiting = "Productivity/Waiting.md"
someday = "Productivity/Someday.md"
projects_folder = "Projects"
```

- The four note keys must resolve to contained `.md` paths outside ignored folders. `projects_folder` must resolve to a contained folder path outside ignored folders. Existing non-note files at note targets are refused; missing note files/folders are created on first write with managed frontmatter. Path normalization and containment reuse `src/core/config/paths.ts` and storage adapters.
- A layout is usable per key: capture needs `inbox`; project/action aggregation needs valid list/project paths; project creation additionally needs `projects_folder`. Any missing or invalid needed key produces a structured configuration problem and localized guidance; there is no locale- or hardcoded-path fallback after configuration is absent/invalid.
- First-time setup proposes a complete layout based on the active locale. Suggested values are pure core data, never inferred during navigation:

| Locale | Inbox | Actions | Waiting | Someday | Projects folder |
|---|---|---|---|---|---|
| `en` | `Productivity/Inbox.md` | `Productivity/Actions.md` | `Productivity/Waiting.md` | `Productivity/Someday.md` | `Projects` |
| `es` | `Productividad/Bandeja de entrada.md` | `Productividad/Acciones.md` | `Productividad/En espera.md` | `Productividad/Algún día.md` | `Proyectos` |
| `fr` | `Productivité/Boîte de réception.md` | `Productivité/Actions.md` | `Productivité/En attente.md` | `Productivité/Plus tard.md` | `Projets` |
| `de` | `Produktivität/Posteingang.md` | `Produktivität/Aktionen.md` | `Produktivität/Warten.md` | `Produktivität/Irgendwann.md` | `Projekte` |
| `it` | `Produttività/Posta in arrivo.md` | `Produttività/Azioni.md` | `Produttività/In attesa.md` | `Produttività/Un giorno.md` | `Progetti` |
| `pt_BR` | `Produtividade/Caixa de entrada.md` | `Produtividade/Ações.md` | `Produtividade/Aguardando.md` | `Produtividade/Algum dia.md` | `Projetos` |

- Unknown/missing locales use English. A locale lookup uses the base language (`fr-CA` → `fr`); `pt_BR` is matched before generic `pt`. Suggested Unicode names are NFC-normalized and validated with the same portable path rules as other notebook paths. Tests cover every shipped locale and path normalization.
- Accepting setup writes all five keys explicitly using a new format-preserving `ConfigEdit` variant (for example `set-productivity-layout`) that preserves comments, unknown keys, and unrelated settings. The editor can reset fields to the current locale's suggestions without saving; saving only changes config, never moves/renames/deletes notes. Changing interface language later translates labels and dates only.
- Configuration diagnostics are per-key like the rest of `cartapacio.toml`. A malformed edit does not partially write files; settings UI prevents invalid submissions and shows localized path errors.

### Portable Markdown data model

Project notes are normal marker-valid notes anywhere outside ignored folders with a `productivity` frontmatter mapping:

```yaml
productivity:
  outcome: "Ship version 1.0"
  status: active # active | someday | done
```

- A project requires a non-empty string `outcome` and valid `status`; other frontmatter and unknown keys are preserved. Invalid productivity frontmatter is not treated as a project and is reported as a diagnostic, not rewritten.
- Actions are top-level unchecked task list items. Within active project notes and the configured actions note they default to **next actions** unless annotated as waiting or scheduled. Nested tasks, fenced code, ignored folders, and tasks in someday/done projects are excluded from active action aggregation.
- Documented inline tokens are locale-neutral and optional except where they define a type:
  - `#ctx/<label>`: zero or more user-defined contexts; labels use Unicode letters/numbers plus `_` or `-`, with no whitespace.
  - `#time/<positive-int>m`: estimated minutes.
  - `#energy/low|medium|high`: canonical energy level, localized only for display.
  - `#waiting`: waiting item; optional `#follow/YYYY-MM-DD`. Completion means the awaited result arrived.
  - `#scheduled/YYYY-MM-DD` or `#scheduled/YYYY-MM-DDTHH:mm`: day/time-specific commitment stored as local wall time. It is mutually exclusive with `#waiting`.
- Token parsing returns exact source offsets and token spans. Views display action text with recognized tokens removed; mutation helpers edit only targeted marker/text/token spans and preserve all other bytes. Unknown `#`-tokens are ordinary text. Duplicate/conflicting annotations (multiple times/energies, both waiting and scheduled, invalid date) are diagnostics and are never auto-normalized.
- Someday items are plain top-level list items in the configured someday note (no checkbox), so they do not enter the generic pending-task stream. Reference items are ordinary notes; discard removes an inbox list item with Undo rather than moving a whole file to Trash.
- List items include their nested continuation block, so capture/clarification preserves sub-bullets and indented paragraphs as one movable item.
- A project status change to `done` warns about open tasks and requires explicit confirmation; it never marks/removes/moves tasks. Projection marks an active project stalled when it has no pending top-level next action, scheduled item, or waiting item.

### Core architecture and reuse

Use `StorageAdapter` directly in pure use-case functions rather than adding a parallel storage abstraction. Split modules to respect the 1,000-line limit:

- `src/core/productivity/layout.ts`: layout types, locale suggestions/fallback, path/config validation, structured problems.
- `src/core/productivity/metadata.ts`: project frontmatter reading/validation, line scanner for top-level list blocks and fenced-code exclusion, token parse/format, target-span edit helpers.
- `src/core/productivity/workflow.ts`: capture, move/clarify, discard, project creation/status, action completion; destination-first/no-loss ordering, baselines, headers/timestamps.
- `src/core/productivity/views.ts`: pure projections for overview, next actions, projects/stalled, waiting, scheduled, someday, Today, and review signals; optional filtering by context, max minutes, and energy.
- `src/core/productivity/review.ts` or a split in `views.ts` if size requires: app-local review progress/last-review state codec, no note mutation.

The workflow receives storage, page snapshots, layout, and `now`; it returns DTOs and newly computed baselines so the host/renderer can update without a stale shadow model. Filtering keeps actions missing the requested attribute in an explicit unclassified/unestimated group, so no action is silently hidden. Today uses local calendar date/time and includes scheduled items due today/overdue and waiting follow-ups due; it never creates/modifies tasks or calendar entries.

### Capture path and editor coordination

The Productivity view shows an always-visible inline Quick Capture field at the top of its content area, focused by default whenever the view opens, with an adjacent Capture button and a gear button that opens Layout Settings. Enter or Capture submits the current text through the same capture path; success clears the field and returns focus for the next idea, while failures or incomplete setup retain the text. The application-wide Quick Capture action (main menu and `Ctrl+Shift+I`) opens an accessible in-app overlay with one focused multiline field, Enter to confirm, Esc to cancel, and a single capture item per submission. Multiline overlay text becomes one bullet with continuation lines indented.

- If no complete layout exists, the first capture opens the localized setup dialog prefilled from the active locale; cancellation returns to capture with text retained. Accepting config resumes the capture.
- Because the open editor buffer lives in the renderer, capture coordinates there: if the resolved inbox path equals the open note, the renderer inserts the bullet block into that document session (through the editor/save path) and triggers or lets autosave persist it. This handles both clean and dirty inbox buffers without a host write racing autosave.
- If the inbox is closed, the renderer calls a typed IPC host use case that performs a baseline-checked atomic append using `StorageAdapter`; the host returns updated snapshot/baseline data. A conflict leaves the file untouched and returns the entered text to the capture surface for retry/copy.
- A capture result identifies the exact appended block/range/hash. Undo verifies that exact block is still unchanged before removing it; if later edits or external changes touched it, Undo refuses and reports why rather than removing newer content. Undo does not delete other edits.
- MCP capture has no GUI buffer; it uses the same core append operation with atomic conflict detection. Existing GUI save conflict checks protect a dirty editor from overwriting an MCP-written note.

### Clarification transactions

The clarification UI selects one inbox item at a time, allows editing its text, and records the loaded source block fingerprint. Applying a decision re-reads the source, verifies the block still matches, and then:

1. **Discard**: remove only the source block with an in-memory Undo snapshot; no file Trash entry.
2. **Reference**: create a normal marker-valid note (using existing note creation rules) or append to an existing chosen note; verify success before source removal.
3. **Someday**: append a plain bullet to the configured someday note; verify success before source removal.
4. **Next action / scheduled / waiting**: append a top-level task with canonical tokens to the chosen active project note or appropriate standalone list note; verify success before source removal. Scheduled requires a parseable date; waiting accepts optional follow-up date.
5. **Project**: create a marker-valid project note in the configured projects folder with outcome/status active, append the first action in the same note write, then remove the inbox block.
6. **Do now**: keep the original item unchanged while a temporary focus surface is open; Done removes it with Undo, Return leaves it untouched.

Cross-note operations are destination-first: destination write/verify precedes source removal. If source removal fails, the duplicate remains visible in Inbox and at the destination rather than losing data. All writes use `StorageAdapter` baselines/atomic writes, preserve mode, and existing managed timestamp rules. Stale-source conflicts refresh the item and show a localized error.

### Host, IPC, MCP, and shared semantics

- Extend the existing typed IPC channel/preload contract with narrowly scoped productivity commands: layout config read/save, capture append, overview/views query or snapshot-derived DTO, clarify transitions, project/action mutations, and review state read/write. Router validation rejects malformed payloads, invalid paths, and stale baselines before core calls. The host uses shared core codecs and reuses note creation/saving/scanning helpers.
- Add MCP catalog tools `get_productivity_overview` and `capture_productivity_item` and prompt `review_productivity`. The runtime resolves plugin activation with the same shared rules using app-wide preferences read-only plus notebook overrides; disabled/unconfigured/ignored-path cases return structured errors and write nothing. Tools reuse the core parser/projections/capture; no tool mutates classification, schedules, deletes, or completes productivity items. Regenerate `openmcp.json` and keep schema/drift tests passing.
- The MCP runtime remains headless and does not write GUI preferences or review-progress state. `review_productivity` prompt text instructs assistants to inspect overview/page resources and propose clarifications rather than applying them.

### Localization and accessibility

- Add every visible string to `po/cartapacio.pot`, `po/POTFILES`, and the shipped catalogs `es`, `fr`, `de`, `pt_BR`, and `it` with non-fuzzy translations and correct plural forms. Update `docs/development/translation-glossary.md` with canonical terms and locale decisions for the productivity concepts.
- Stored tokens/statuses remain canonical; UI localizes labels and formats dates/durations via the existing i18n formatting layer. Locale suggestion tables live in pure core code and are unit-tested for all shipped locales plus fallback/base-language handling.
- Follow existing HIG/access patterns: semantic landmarks and headings, focus trapping/restoration for quick capture/setup, visible focus, accessible names including action text/effect, single-click/keyboard activation, non-color-only markers for waiting/scheduled/stalled/overdue, localized empty/error states, and no hover-only controls. Manual UI verification docs gain productivity checks in all locales.
- Review progress and last-review timestamp live in app-local per-notebook state (versioned, atomic, ignored by MCP writes), never in notebook files; no scores/streaks are stored.

### Diagram

```mermaid
classDiagram
    class ProductivityLayout {
      +notePaths()
      +projectsFolder
      +suggest(locale)
      +validate(config)
    }
    class ProductivityMetadata {
      +parseProject(note)
      +scanListItems(body)
      +parseTokens(text)
      +formatTokens(attrs)
      +applyTargetedEdit(source, span, text)
    }
    class ProductivityWorkflow {
      +captureItem(storage, layout, text, now)
      +clarifyItem(storage, layout, item, decision, now)
      +createProject(storage, layout, input, now)
      +setProjectStatus(storage, rel, status, now)
      +completeAction(storage, item, now)
    }
    class ProductivityViews {
      +overview(notes, layout)
      +nextActions(overview, filters)
      +projects(overview)
      +today(overview, localNow)
      +reviewSignals(overview, localNow)
    }
    class StorageAdapter {
      <<port>>
      +readText(rel)
      +writeAtomic(rel, bytes, options)
      +baseline(rel)
    }
    class DesktopAdapter {
      +ipcHandlers()
      +captureViaOpenBuffer()
      +persistLocalReviewState()
    }
    class McpAdapter {
      +getProductivityOverview(workspace)
      +captureProductivityItem(workspace, text)
      +reviewProductivityPrompt(workspace, language)
    }
    class RendererProductivity {
      +QuickCaptureOverlay()
      +ClarificationView()
      +ProductivityViews()
      +ReviewView()
      +LayoutSettings()
    }
    ProductivityWorkflow --> StorageAdapter
    ProductivityWorkflow --> ProductivityMetadata
    ProductivityWorkflow --> ProductivityLayout
    ProductivityViews --> ProductivityMetadata
    ProductivityViews --> ProductivityLayout
    DesktopAdapter --> ProductivityWorkflow
    DesktopAdapter --> ProductivityViews
    McpAdapter --> ProductivityWorkflow
    McpAdapter --> ProductivityViews
    RendererProductivity --> DesktopAdapter
```

## Risks / Trade-offs

- **Inline annotations clutter raw Markdown** → keep them optional and canonical, have views display cleaned text, preserve unknown tokens/bytes, and offer UI-generated edits so users rarely type tokens manually.
- **Cross-file clarification is not transactionally atomic across two notes** → always write/verify destination before source removal and surface duplicates for resolution; never remove source first.
- **Capture can race an open editor or MCP writer** → route open-inbox capture through the renderer document session, use baseline-checked atomic appends when closed, and surface conflicts while retaining input.
- **Locale-suggested paths could break after a language switch** → persist explicit paths at setup, never infer defaults once configured, and never rename/move notes on language change.
- **Localized Unicode filenames can differ across platforms** → normalize NFC, validate contained paths with existing path rules, add cross-platform path tests, and allow any user-configured ASCII/legacy layout.
- **Productivity can become heavy process overhead** → plugin is disabled by default; metadata fields are optional; immediate actions and quick capture are first-class; no mandatory priorities, scores, streaks, or review compliance metrics.
- **Existing generic task views show metadata tokens** → keep the generic task behavior unchanged and document that productivity views provide cleaned text and filtering; users who do not enable the plugin see no change.
- **Deriving views on large notebooks could lag** → reuse snapshot generations/scanning and pure projections, refresh on existing change events, and add performance tests for large notebooks.
- **MCP automation could mutate ambiguous classifications** → expose only read overview, raw capture, and a proposal prompt; classification remains explicit in the desktop UI.
- **Translation drift across six locales** → update template/POTFILES/catalogs/glossary together, enforce i18n checks, add locale-specific suggestion tests, and cover every locale in manual verification.

## Migration Plan

- No existing notes or configuration change when upgrading. The plugin is absent from UI until enabled per notebook; activation itself creates no notes or folders.
- First use that requires the layout opens setup with localized suggestions; accepting writes `[productivity]` keys through format-preserving config edits. Users may point paths to existing notes or accept new ones created on first write.
- Disabling the plugin leaves every note, metadata block, and configuration path untouched, so rollback is simply disabling/hiding the plugin; uninstalling the app still leaves plain Markdown.
- No data migration is needed for later locale/path changes; old list/project notes remain ordinary notes and never get automatically moved or deleted.
