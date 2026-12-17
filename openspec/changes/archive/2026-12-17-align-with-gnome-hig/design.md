# Design

## Context

See `proposal.md` for motivation. The GNOME HIG local checkout (`tmp/developer.gnome.org-hig`) guides the shell behavior:

- `guidelines/adaptive.rst` calls for container widths that work without manual resizing and maximum-width frames for large windows.
- `patterns/containers/utility-panes.rst` defines the right-hand Contents panel as a utility pane that overlays content when space is limited and uses `F9` when visibility is toggled.
- `reference/keyboard.rst` and `guidelines/keyboard.rst` assign `Ctrl+Q` to Quit, `Ctrl+W` to Close, `Alt+Return` to Properties, and `F9` to Side Pane.
- `guidelines/writing-style.rst` and `guidelines/typography.rst` define capitalization, ellipsis, period, and Unicode punctuation rules.
- `guidelines/accessibility.rst` and `patterns/controls/menus.rst` expect access keys for labelled controls and menu items.
- `guidelines/ui-styling.rst` asks apps to rely on libadwaita widgets and style classes instead of custom layout behavior.
- `patterns/containers/header-bars.rst` asks for a small number of context-relevant controls, grouped with `spacer` separators, and a blank drag area.

`AppState` in `src/storage/state.rs` owns the versioned `state.conf` format for window geometry, maximized state, and the last opened notebook. Unknown keys are ignored and missing keys keep defaults, so adding a field can remain compatible with existing files. In the UI, `TocPanelState.open` holds the visibility choice for the session, `ShellUi::sync_controls` derives effective panel visibility from toggle availability and `open`, and `ShellUi::on_toc_toggled` updates `open`. The shell uses `AdwNavigationSplitView` for the left sidebar (`200..300` px, `0.25` fraction) and `AdwOverlaySplitView` for Contents (`220..300` px, `0.25` fraction, pinned, right side). Both currently collapse at the shared `720sp` breakpoint. `register_accels` registers window actions but has no quit/close/Properties/F9 bindings. Menu labels already use `_` mnemonic prefixes, while other labelled controls do not expose access keys.

## Goals / Non-Goals

**Goals:**

- Persist the user's Contents panel visibility app-wide in `state.conf` without touching capability preferences or notebook files.
- Make header toggle, `F9`, and persisted state share one visibility path, and make unavailable contexts no-ops for shortcuts.
- Delay content compression by making Contents overlay at `900sp` while the left sidebar stays side-by-side until `720sp`.
- Provide standard `Ctrl+Q`, `Ctrl+W`, `Alt+Return`, and `F9` shortcuts through the same guarded action paths as their visible controls.
- Give labelled controls and menus GNOME access keys with unique mnemonics per surface and clean accessible names.
- Reduce content header density by removing the duplicate Open Notebook button, hiding New Page without a notebook, and grouping the remaining controls with `spacer` separators.
- Normalize visible interface writing to HIG punctuation, ellipsis, capitalization, and period rules.
- Preserve automatic libadwaita pane widths and existing Read/Edit width tokens as HIG-aligned behavior.

**Non-Goals:**

- Draggable split-view dividers, manual width resizing, or width settings for the sidebars, Read view, or editor.
- Per-notebook visibility or any new `cartapacio.toml` setting beyond the existing dialog label spelling.
- Changing when Contents, Tasks, Back/Forward, Page Menu, New Page (when a notebook is open), or Edit/Done is available, or changing panel contents and Read/Edit typography.
- Moving Tasks, Contents, Page Menu, New Page, or Edit into another menu as a further density reduction.
- Adding unrelated shortcuts such as print, help, search, or a keyboard-shortcuts dialog.

## Decisions

### Store `toc_open` in `AppState` and keep format version 1

Add `pub toc_open: bool` to `AppState`, defaulting to `true`, serialized as `toc_open=true|false` and parsed with the same strict boolean handling as `maximized`. Missing keys keep the default, and older builds ignore the unknown key. Bumping the version would make existing builds reject updated state files and is unnecessary because the format change is additive.

Alternative considered: storing visibility in `preferences.conf`. Rejected because panel visibility is window state, not capability configuration, and `state.conf` is already the home for app UI state outside notebooks. Per-notebook storage in `cartapacio.toml` was rejected because every toggle would rewrite a versioned notebook file and mix UI state with notebook configuration.

### One visibility path for header toggle and F9

Introduce one shell helper that sets `toc_state.open`, synchronizes controls, and saves state; the header toggle handler and a new `win.toggle-toc` action both delegate to it. The action is enabled only when `toc_toggle_available` is true, so `F9` has no effect in Edit view, on headingless pages, in Tasks view, or when the `toc` capability is disabled. Register F9 with `app.set_accels_for_action("win.toggle-toc", &["F9"])` and update the header tooltip to `Table of Contents (F9)` while keeping the accessible name `Table of Contents`.

Alternative considered: attaching a shortcut controller directly to the toggle button. Rejected because a window action keeps availability, persistence, and focus behavior in one place and works regardless of which widget has focus.

### Separate adaptive breakpoint for the Contents utility pane

Replace the single shared compact breakpoint with two breakpoints: the existing `720sp` breakpoint collapses only `split_view` (left sidebar), and a new `900sp` breakpoint sets `toc_split.collapsed = true` while still allowing the sidebar to be shown as an overlay when toggled. The default `1024` px window keeps both panes side-by-side; between `721sp` and `900sp` the left sidebar stays visible while Contents overlays the Read content; at `720sp` and below both behave as compact panes.

Alternative considered: keeping both split views on the same `720sp` breakpoint. Rejected because between `720sp` and `900sp` the sidebar and Contents squeeze the Read view below a comfortable width; HIG adaptive guidance specifically calls for utility panes to overlay when there is not enough width.

### Keep automatic, non-draggable widths

Do not replace libadwaita split views with `GtkPaned`. HIG adaptive guidance explicitly favors container widths that adjust automatically without manual user resizing, and libadwaita split views provide the native behavior (`AdwNavigationSplitView` for the sidebar and `AdwOverlaySplitView` for the utility pane). Keep the current min/max sidebar ranges, `0.25` fractions, `CONTENT_MAX_WIDTH = 720`, and `READ_MEASURE_WIDTH = 600` as maximum-width frames that prevent excessively long lines.

Alternative considered: custom drag handles or user width preferences. Rejected as extra UI chrome and complexity that conflicts with the HIG's automatic-width guidance and libadwaita's split-view model.

### Guarded shortcuts share the existing action paths

Use one guarded action path for each shortcut so keyboard and visible controls cannot diverge:

- `F9` activates the Contents toggle path and writes `toc_open`.
- `Ctrl+Q` activates an application `quit` action that closes the primary window through the normal window-close path rather than calling `gtk::Application::quit` directly, so `connect_close_request` flushes edits, saves state, and stops the close if flushing fails. The action is registered once per application.
- `Ctrl+W` activates a window close action that calls `window.close()` through the same close-request guard.
- `Alt+Return` activates the existing Properties action only when the Page Menu is available (`has_note && !showing_tasks`), so it opens Properties in Read or Edit and is inert in Tasks or without a page.

Alternative considered: bypassing the close-request hook for shutdown or allowing Properties from hidden contexts. Rejected because both would break flush/save invariants or open dialogs from contexts where the visible action is unavailable.

### Access keys through libadwaita's native mnemonic support

Use `use-underline` on widgets that support mnemonics (`AdwButtonContent`, `AdwSwitchRow`, `AdwComboRow`, `AdwPreferencesRow` variants, `AdwActionRow`/`AdwExpanderRow` where appropriate, and `GtkButton`/labels linked to entries) and keep the existing `_`-prefixed menu labels. Choose mnemonics deliberately per window or dialog so they are unique within that surface, avoid thin letters and reserved conflicts, and keep explicit accessible labels free of the mnemonic underscore. Header icon-only controls remain covered by their tooltips and keyboard navigation rather than access keys because they have no visible label.

Alternative considered: relying only on Tab navigation. Rejected because GNOME HIG expects access keys for labelled controls and every menu item; using the toolkit mnemonic mechanism avoids custom key handling and stays consistent with translating labels.

### Reduce content header density with existing controls

Keep every required control but remove redundancy and group it semantically:

- Remove the content-header `Open Notebook` button because the same action already exists in Main Menu above the sidebar, `Ctrl+O`, and the no-notebook placeholder. The action, accelerator, menu item, and placeholder buttons remain unchanged.
- Store the `New Page` header button on `ShellUi` and hide it when no notebook is open, rather than showing a disabled page action on initial placeholders. When a notebook is open it remains the leading creation action.
- Keep existing contextual visibility rules for Back/Forward, Page Menu, Tasks, Contents, and Edit/Done, so typical pages show four to five controls and the worst case drops from eight to seven.
- Insert `spacer`-class separators between navigation (Back/Forward), creation (New Page), page actions (Page Menu), view toggles (Tasks/Contents), and mode (Edit/Done), syncing separator visibility with adjacent groups so empty states never show orphan separators. Accessible presentation marks separators as presentational.

Alternative considered: moving Tasks and/or Contents into a view or overflow menu. Rejected for this pass because it loses one-click pressed-state toggles in the header and requires changing `task-tracking` and/or `page-toc` behavior; revisit only if the reduced header still feels crowded on the host desktop.

### HIG writing conventions in visible strings

Standardize visible UI strings on the HIG writing rules:

- Use typographic apostrophes (`’`) in labels and messages, including `Today’s Journal` and failure messages such as `Couldn’t open page`.
- Use ellipses only when further input or confirmation is required: keep `Open Notebook…`, `New Notebook…`, `Journal for Date…`, `Rename…`, `Move…`, `Choose…`, and `Add…`; rename `Notebook Settings…` to `Notebook Settings` because it opens a settings dialog analogous to `Preferences`, and keep `Properties` without an ellipsis.
- Use header capitalization for headings, short labels, menu items, tooltips, buttons, and switches; sentence capitalization for explanatory text and field labels; and omit trailing periods on headings, descriptions, and single-sentence messages unless multiple sentences require them.

Alternative considered: limiting the change to apostrophes only. Rejected because the settings dialog ellipsis is the other concrete HIG writing divergence identified in the audit; leaving it would keep contradictory specs and docs.

### Design diagrams

```mermaid
classDiagram
    class AppState {
        +Option~PathBuf~ last_notebook
        +i32 window_width
        +i32 window_height
        +bool maximized
        +bool toc_open
        +load(Path) AppState
        +save(Path) ioResult
    }
    class ShellState {
        +TocPanelState toc_state
    }
    class TocPanelState {
        +bool available
        +bool open
    }
    class ShellUi {
        +set_toc_open(bool active)
        +on_toc_toggled(bool active)
        +request_properties()
        +save_state()
        +sync_controls()
    }
    class Actions {
        +win.toggle-toc : F9
        +win.properties : Alt+Return
        +win.close : Ctrl+W
        +app.quit : Ctrl+Q
    }
    ShellUi --> ShellState : mutates
    ShellState --> TocPanelState : owns
    ShellUi --> AppState : loads and saves
    AppState --> TocPanelState : restores open
    Actions --> ShellUi : guarded callbacks
```

The storage type owns serialization only, the shell owns visibility and action policy, and every keyboard shortcut delegates to the same guarded action path as its visible control (single responsibility, DRY, KISS). Mnemonic handling stays in toolkit widgets and labels rather than a separate key-event layer.

```mermaid
sequenceDiagram
    participant User
    participant Shortcut as Header TOC or F9
    participant Shell as ShellUi
    participant State as state.conf
    User->>Shortcut: Activate toggle or press F9
    Shortcut->>Shell: toggle action
    Shell->>Shell: toc_state.open = active
    Shell->>Shell: sync_controls()
    Shell->>State: save_state() writes toc_open
    Note over Shell,State: Edit view, headingless pages, Tasks view, and disabled<br/>capability only affect derived visibility and F9 is inert
```

```mermaid
sequenceDiagram
    participant User
    participant Action as Ctrl+Q or Ctrl+W
    participant Window as Main window
    participant Shell as ShellUi
    User->>Action: Press shortcut
    Action->>Window: close()
    Window->>Shell: close-request handler
    alt Pending edits flush succeeds
        Shell->>Shell: flush_pending_changes()
        Shell->>Shell: save_state()
        Shell-->>Window: Proceed
        Window-->>Action: last window closes and process exits
    else Flush fails
        Shell-->>Window: Stop
        Window-->>User: Window remains open with save-failure banner
    end
```

## Risks / Trade-offs

- **Corrupt or hand-edited `toc_open` value** -> Existing parser treats malformed known keys as an invalid state file and falls back to all defaults; tests cover malformed and missing values.
- **Toggle or F9 writes all state fields** -> `save_state()` already represents the complete snapshot and writes atomically; one writer keeps geometry, notebook, and visibility consistent.
- **F9 conflicts with text input or shortcuts** -> F9 is not consumed by `GtkTextView`; the action is enabled only when the header toggle is available, and host verification covers Read and Edit focus.
- **Medium-width overlay surprises users** -> The panel still opens when toggled and keeps its pressed state; `900sp` keeps the default `1024` px window side-by-side while protecting the reading column on narrower windows.
- **Ctrl+Q/Ctrl+W bypasses save guard if implemented incorrectly** -> Both route through `window.close()` and tests/manual verification confirm pending edits and state save before exit.
- **Access-key collisions or broken accessible names** -> Keep mnemonics unique per surface, preserve explicit accessible names without markers, and verify with keyboard focus traversal.
- **Alt+Return consumes a text shortcut** -> Confirm it works in Edit view without changing editor content and is gated by Page Menu availability.
- **Renaming `Notebook Settings` and apostrophes breaks exact-string tests/docs** -> Update UI constants, tests, affected specs, and documentation in the same change.
- **Header spacers leave gaps or orphan separators when controls hide** -> Keep group visibility logic centralized in `sync_controls` and derive each separator's visibility from its adjacent groups; verify placeholder, Read, Edit, and Tasks states.
- **Removing the header Open button reduces discoverability** -> Main Menu remains above the sidebar with `Open Notebook…`, `Ctrl+O` stays registered, and no-notebook placeholders keep explicit Open Notebook… buttons.
- **Global visibility affects all notebooks** -> Intended app-wide behavior matching other `state.conf` state; documented in the user guide.
