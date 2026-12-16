# Design

## Context

See `proposal.md` for motivation and the `journal`, `shell-plugins`, and `notebook-interface` deltas for required behavior.

Cartapacio already has a static compile-time shell plugin registry (`src/plugins/mod.rs`) with generated Preferences rows, persisted enablement state, notebook overrides, and immediate activation (`ShellPluginSet`). The existing `tasks-explorer` plugin establishes the pattern: UI-independent descriptor and helpers under `src/plugins/<plugin>/`, GTK integration under `src/app/plugins/<plugin>/`, and activation checks before exposing or opening any surface.

Journal note policy already lives in `src/notebook/journal.rs`: canonical paths `<folder>/YYYY/MM/YYYY-MM-DD.md`, date titles, and open-or-create behavior. It must stay available to the notebook even when the plugin is disabled because journal entries are ordinary pages and `[journal] folder` remains a notebook setting. The sidebar currently renders only the flattened page tree in `src/app/sidebar.rs`; the primary menu is built once from a static item list in `src/app/widgets.rs`; and the journal actions and date dialog live in `src/app/journal.rs`.

## Goals / Non-Goals

**Goals:**

- Register `journal` as a built-in, default-enabled shell plugin with no runtime loading or plugin ABI.
- Gate journal menu items, `Ctrl+J`, the sidebar journal view toggle, and the calendar view through one resolved activation query and apply changes immediately.
- Provide a sidebar calendar view that marks days with canonical entries using a non-color cue and accessible status, navigates months, and opens or creates entries through the existing journal flow.
- Keep date-to-path, open-or-create, template, metadata, and error behavior shared with the existing Today's Journal and `Journal for Date…` actions.

**Non-Goals:**

- Persistent sidebar view selection or selected month across restarts.
- Separate journal storage, new note syntax, or special Read/Edit surfaces for journal entries.
- Marking renamed or moved journal pages; marks follow canonical journal paths.
- Removing or hiding journal notes from the normal page tree, tasks, links, or notebook settings when the plugin is disabled.
- Replacing the `Journal for Date…` dialog; it remains available while the plugin is active.

## Decisions

### Journal plugin module and registry entry

Add `src/plugins/journal/mod.rs` with `JOURNAL_ID = "journal"`, `JournalPlugin`, and a descriptor with label `Journal`, a description covering journal actions and the sidebar calendar, `default_enabled: true`, and `Availability::Available`. Register one entry in `SHELL_PLUGINS`. The Preferences dialog, persisted preference loading, notebook `[plugins]` overrides, and `ShellPluginSet` then pick it up without special cases.

Keep `src/notebook/journal.rs` as the single source of truth for canonical paths, titles, and open-or-create behavior. Add UI-independent calendar helpers in `src/plugins/journal/calendar.rs`:

- `month_grid(year, month) -> Vec<Option<NaiveDate>>` builds a deterministic Monday-start grid for the month, covering leading/trailing blanks and leap years.
- `entry_days(root, journal_folder, year, month) -> BTreeSet<NaiveDate>` checks each day of that month at its canonical `journal_relative_path_in` path with a regular non-symlink file check. Missing folders or unreadable paths yield no entries rather than failing the sidebar; day selection still reports open/create errors with the existing toast.

Checking the month's canonical paths directly keeps detection aligned with the existing date-to-path rule (DRY), avoids parsing arbitrary filenames as journal dates, and costs at most 31 metadata checks when a month is displayed.

**Alternative considered:** Put journal calendar logic in `src/notebook/journal.rs`. Rejected because the calendar is plugin behavior and keeping the plugin core directory own its model makes plugin boundaries visible while reusing the journal policy helpers.

**Alternative considered:** Fold journal behavior into the Markdown capability registry. Rejected because the journal is a shell surface with menu actions, shortcuts, and sidebar widgets, not a Read-view renderer.

### Sidebar stack with an accessible view toggle

Replace the sidebar's single scrolled page list with a vertical layout: a header view toggle and a `GtkStack` containing the existing page-tree scrolled list (`"tree"`) and a journal calendar view (`"journal"`). The header keeps the primary menu button above the sidebar list and adds a calendar `ToggleButton` labeled with tooltip `Journal Calendar` and accessible name `Journal Calendar`, exposing its pressed state. The toggle is visible only when a notebook is open and `ShellPluginSet::is_active(JOURNAL_ID)` is true.

`ShellState` gains a transient sidebar view value (`Tree` by default) and the displayed calendar month (first day of the current local month when the calendar is first shown or when the notebook changes). Switching back to the tree preserves the current page selection and sidebar row mapping; switching to the calendar leaves the open page and note content in place. Closing the notebook, opening another notebook, or disabling the plugin returns the sidebar to the tree. Selection is not persisted.

Keeping the calendar inside the sidebar matches the requested alternative to the page tree: day selection changes the content area while the calendar remains visible for browsing nearby days, and the existing sidebar width bounds are sufficient for a seven-column month grid.

**Alternative considered:** Use `GtkCalendar`. Rejected because it does not expose per-day entry markers or custom accessible day status, and styling individual days is awkward. A small grid of day buttons gives explicit non-color markers, accessible names, and predictable month navigation.

### Calendar view and shared journal opening flow

The GTK calendar view under `src/app/plugins/journal/` builds a header with Previous Month and Next Month buttons around a month/year title, a weekday header row, and seven-column day buttons. Each day button:

- activates the shared `open_journal_for_date` flow (flush pending edits first, then allow Save/Discard/Cancel guard; open existing files unchanged in Read view or create missing files in Edit view with the configured journal folder, managed front matter, and page template);
- exposes an accessible name containing the full date and whether an entry exists, and shows a non-color marker (such as a small dot or symbolic glyph) for days with entries in addition to any theme styling;
- keeps the calendar view visible after opening the entry so the new or existing mark can be seen.

After a successful day open/create, notebook reload, plugin activation, or month navigation, the calendar rescans `entry_days` for the displayed month and updates the day buttons. Month navigation is available even in months with no entries. Failed creation or reading uses the existing toast and preserves the current page and calendar state.

The existing journal actions and date dialog move under `src/app/plugins/journal/` and call the same opening flow. The date dialog remains unchanged and shares the same configured-folder and template handling.

### Plugin activation, menu gating, and accelerators

Extend `ShellState` with journal UI state and route all plugin changes through `apply_shell_plugin_state`. For the journal plugin:

- build the primary menu model dynamically so `Today's Journal` and `Journal for Date…` are present only while the journal plugin is active, keeping the existing item order for the remaining items;
- register or clear the `Ctrl+J` accelerator and guard the `today-journal` and `journal-date` action handlers on plugin activation, so disabled entry points cannot open a journal entry;
- show or hide the sidebar toggle based on notebook availability and plugin activation;
- when the plugin becomes inactive while the calendar view is shown, switch the sidebar back to the tree and refresh its rows, without altering note bytes or the open page.

Because `notebook-interface` requires the journal items to disappear and return immediately, the menu model and accelerator are updated on every activation recomputation (Preferences toggles, notebook changes, plugin on/off), not only at startup. The journal plugin's activation state is also checked by notebook activation so a new notebook applies its `[plugins] journal = false` override before menu or sidebar wiring.

`[journal] folder` validation and the Notebook Settings journal folder chooser remain core notebook behavior; disabling the plugin only removes journal entry points and the calendar view.

### SOLID, DRY, and KISS structure

```mermaid
classDiagram
    class ShellPlugin {
        <<trait>>
        +descriptor() ShellPluginDescriptor
    }
    class JournalPlugin {
        +descriptor() ShellPluginDescriptor
    }
    class JournalCalendarModel {
        +month_grid(year, month) Vec~Option~NaiveDate~~
        +entry_days(root, folder, year, month) BTreeSet~NaiveDate~
    }
    class JournalPolicy {
        +journal_relative_path_in(folder, date) PathBuf
        +open_journal_note_with(root, folder, date, now, template) JournalOpen
    }
    class ShellPluginSet {
        +is_active(id) bool
    }
    class ShellState {
        +plugins ShellPluginSet
        +sidebar_view SidebarView
        +journal_month NaiveDate
    }
    class SidebarViews {
        +stack GtkStack
        +tree_page() Widget
        +journal_page() JournalCalendarWidgets
    }
    class JournalUi {
        +sync_menu_and_accels()
        +show_calendar()
        +open_day(date)
        +refresh_marks()
    }
    class PreferencesDialog {
        +render_plugin_rows()
    }

    ShellPlugin <|.. JournalPlugin
    JournalPlugin --> ShellPluginSet : resolved by
    JournalPolicy --> JournalCalendarModel : reused path rule
    JournalCalendarModel --> JournalPolicy : canonical path check
    ShellState --> ShellPluginSet : gates journal UI
    ShellState --> JournalPolicy : opens entries
    SidebarViews --> JournalUi : hosts calendar
    JournalUi --> JournalCalendarModel : builds month marks
    JournalUi --> ShellState : updates view state
    PreferencesDialog --> ShellPluginSet : toggles persisted state
```

```mermaid
sequenceDiagram
    actor User
    participant Prefs as PreferencesDialog
    participant Store as RequestedPreferences
    participant Shell as ShellState
    participant Menu as PrimaryMenu/Accels
    participant Sidebar as SidebarViews/JournalCalendar

    User->>Prefs: Disable journal plugin
    Prefs->>Store: set_requested("journal", false) and save
    Prefs->>Shell: recompute_effective_settings() + apply_shell_plugin_state()
    Shell->>Shell: resolve ShellPluginSet
    alt Calendar view is visible
        Shell->>Sidebar: switch to page tree and hide journal toggle
    end
    Shell->>Menu: rebuild menu without journal items and clear Ctrl+J
    Note over Shell,Menu: Journal note files and notebook settings unchanged
    User->>Prefs: Enable journal plugin
    Prefs->>Shell: apply_shell_plugin_state()
    Shell->>Menu: restore journal items and Ctrl+J
    Shell->>Sidebar: expose journal toggle
```

```mermaid
flowchart TD
    A[Today's Journal / Journal for Date… / Calendar day] --> B[Shared open_journal_for_date flow]
    B --> C[journal_relative_path_in + configured folder]
    C --> D{Canonical file exists?}
    D -->|yes| E[Open unchanged in Read view]
    D -->|no| F[Create with date title, front matter, template and open in Edit view]
    E --> G[Reload notebook + refresh calendar marks]
    F --> G
```

The descriptor plugin owns only activation metadata (single responsibility); the journal policy stays the single path/open implementation shared by every entry point (DRY); Preferences and notebook overrides depend on descriptors rather than journal widgets (dependency inversion); and the calendar reads only the displayed month's canonical paths with a small grid (KISS).

## Risks / Trade-offs

- [Calendar marks for renamed or moved entries disappear because canonical paths no longer exist] → Document that marks follow the configured journal folder and canonical dated filenames, consistent with journal creation rules.
- [Dynamic menu rebuilding or accelerator changes can drift from plugin state] → Centralize menu, accelerator, toggle, and sidebar-view reconciliation in one activation sync path and test availability helpers without GTK.
- [Calendar scanning on large notebooks could be expensive] → Check only the displayed month's canonical paths rather than scanning the whole tree, and refresh only on month change, notebook reload, entry creation, or plugin activation.
- [Day marks could rely on color and fail accessibility] → Always pair the visual marker with a symbolic/structural cue and accessible entry status in the day control name.
- [Custom month grid may mishandle week boundaries or leap years] → Keep grid construction in a pure UI-independent helper and unit-test month starts, year rollover, and leap dates.
- [Disabling the plugin while the calendar is visible could leave stale sidebar state or callbacks] → Gate day selection and calendar rendering on `ShellPluginSet::is_active(JOURNAL_ID)`, restore the tree immediately, and clear displayed month/days state.

## Migration Plan

1. Add the `journal` plugin descriptor, calendar helpers, registry entry, and unit tests.
2. Add sidebar view state, toggle, and calendar widgets backed by the shared journal open flow; move journal GTK integration under `src/app/plugins/journal/`.
3. Update menu building, shortcut/action gating, and activation reconciliation for enabling/disabling the plugin and notebook overrides.
4. Refresh marks on notebook reload, entry creation, month navigation, and plugin activation; verify failure paths keep the current page.
5. Update documentation and existing tests for the gated menu and new sidebar view, then refactor and run strict checks.

Rollback removes the plugin registration, sidebar calendar stack/toggle, and menu gating, restoring the unconditional journal menu actions and date dialog; journal note rules and existing notebook files are never rewritten by this change.

## Open Questions

None.
