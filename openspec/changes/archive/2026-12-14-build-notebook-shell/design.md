# Design

## Context

See `proposal.md` for motivation and the delta specs for observable requirements. The repository is a single Rust 2024 binary crate (`src/main.rs`) using `gtk4 = "0.11"` and `libadwaita = "0.9"` directly, with `unsafe_code = "forbid"` and strict Clippy lints. The current window only shows placeholder labels.

This design applies the GNOME Human Interface Guidelines: design principles (design for people, make it simple, reduce user effort, be considerate), relevant patterns (windows, header bars, sidebars, menus, popovers, placeholder pages, toasts, dialogs, tooltips), and guidelines (adaptive, navigation, keyboard, accessibility, UI styling, typography, UI icons, writing style, pointer and touch). Later changes in this repository reuse the same HIG conventions.

## Goals / Non-Goals

**Goals:**

- Create a UI-independent notebook scanner and a standard libadwaita shell that opens a folder and shows its nested sections and notes using the GNOME sidebar navigation pattern.
- Establish HIG-compliant window chrome, primary menu placement, placeholder pages, feedback, shortcuts, typography, and accessibility behavior for later changes to extend.
- Keep the core library free of GTK/libadwaita dependencies so later changes can test note and workspace logic directly.

**Non-Goals:**

- Reading note bodies, parsing YAML front matter, rendering/editing Markdown, or note management actions.
- File watchers, async scanning, search, links, journal, or tasks.
- Custom CSS themes or per-app light/dark preferences; the shell follows the system style.
- Custom app icon artwork; the initial placeholder illustration is included, while the app icon remains a follow-up.

## Decisions

### Core library boundary

Add `src/lib.rs` exposing `pub mod notebook;`, with the binary importing it as `cartapacio::notebook`. Put notebook scanning and snapshot types in `src/notebook.rs` and UI code in `src/app.rs`; `src/main.rs` only sets up the libadwaita application and calls the UI builder. Making the core a library target keeps core types publicly reachable for later changes and avoids dead-code warnings under strict lints while remaining testable without a display.

### Notebook scanning model

Define a `Notebook` snapshot containing the canonical notebook root path and a recursive tree of `Section` values (`name`, relative path, child sections, notes) with `NoteEntry` values (`name` from the file stem for now, relative path). A scan uses `std::fs::read_dir` recursively and:

- skips entries whose names start with `.`,
- skips symbolic links (so external files cannot appear in the notebook),
- treats directories as sections and files ending in `.md` as notes,
- ignores all other files,
- returns an error if the root or a nested directory cannot be read.

Sections and notes are sorted with sections first, then each group by `to_lowercase()` name. Scanning is synchronous because notebooks are local and expected to be modest in size; async scanning would add complexity before a measured need.

`New Notebook…` uses the same folder chooser and allows creating a folder from the chooser. A folder containing any discoverable Markdown note (including in nested folders) is rejected for `New Notebook…` with a short toast naming the problem, while `Open Notebook…` accepts folders with notes. The scanner shows nested sections at any depth with indentation, subject to readable visual spacing.

### HIG-compliant shell and navigation

Build `src/app.rs` with `AdwApplicationWindow`, `AdwToolbarView`, `AdwNavigationSplitView`, and `AdwToastOverlay`. The initial no-notebook placeholder uses a bundled color illustration asset, while the empty-notebook placeholder uses a subtle symbolic icon. The window is resizable, opens at a document-friendly default size (around 1024×680), and stays usable at 1024×600. The notebook index is navigation, so use the sidebar pattern (`AdwNavigationSplitView`) rather than `AdwOverlaySplitView`, which the HIG reserves for utility panes with `F9` toggling. At compact widths the sidebar collapses while remaining reachable through the header bar, and content stays usable. Constrain sidebar and content widths so neither looks excessively wide or narrow on large windows, and constrain reading content to a comfortable maximum width.

Follow the header bar pattern: place leading actions at the start, the window heading/title in the center, and only a small number of context-relevant controls in the bar. With a sidebar, place the primary menu button above the sidebar list, using the standard `open-menu-symbolic` icon with accessible name and tooltip `Main Menu`. Its menu groups app-level actions: `Open Notebook…`, `New Notebook…`, and `About Cartapacio`. Use ellipses where further input is required and header capitalization for headings, buttons, menu items, and tooltips; use sentence capitalization for explanatory text. Open Notebook also appears as a leading header bar action with tooltip `Open Notebook…` and the standard `Ctrl+O` shortcut. `New Notebook…` and the no-notebook placeholder action use the same folder chooser flow; any selected folder becomes the notebook, and an empty folder becomes a new notebook without a marker file.

`About Cartapacio` opens an `AdwAboutDialog` (modal to the window) showing app name and version.

### User-state persistence

Store the last opened notebook path, window width and height, and maximized state in a small local file under the user's XDG state directory (`$XDG_STATE_HOME/cartapacio/state.conf`, falling back to `$HOME/.local/state/cartapacio/state.conf`). Do not write any state or manifest file inside the notebook folder. On startup, reopen the last notebook when present; if it is missing or unreadable, show the no-notebook placeholder and a brief toast. Restore window size and maximized state, but not position, because Wayland compositors control window placement. Core state parsing and validation live in `src/state.rs` with std-only unit tests; the UI supplies the runtime path. All header bar controls have tooltips in header capitalization; all controls expose short descriptive accessible names. Libadwaita handles standard `F10` menu access and `Ctrl+W` window closing.

### Placeholder pages and feedback

The content area uses `AdwStatusPage` with symbolic icons, a heading, and short guidance: no notebook open shows a heading, guidance, and suggested Open Notebook… and New Notebook… actions; an empty notebook shows a neutral symbolic placeholder with heading and guidance describing how notes appear. Headings use HIG heading style; descriptions stay short and use sentence capitalization without trailing periods.

Non-critical notebook open failures are reported with `AdwToast` in the window-level `AdwToastOverlay` using a short informal heading-style title (for example, `Couldn't open notebook`) and keep the previous state intact. Toasts are transient, dismissible, and centered near the bottom of the window, avoiding disruptive modal dialogs for simple errors. The `AdwToastOverlay` is part of the base shell so later changes reuse it for undo and non-critical errors; modal alert dialogs are reserved for actions that require a user response.

UI state is a single `Rc<RefCell<ShellState>>` holding `Option<Notebook>` and any toast state, with callbacks using weak widget references where needed. This avoids GTK subclassing macros and keeps `unsafe_code = "forbid"` intact. The sidebar is a plain `GtkListBox` inside a `GtkScrolledWindow` (not a boxed list, since it is navigation), rebuilt from the notebook snapshot as flattened rows with indentation for nested sections and notes. Note rows are display-only in this change; opening and editing notes belong to the editor change. This change displays note file stems; YAML titles arrive with the note format and editor changes.

### Accessibility, typography, and styling

Use standard libadwaita style classes and system fonts; avoid hard-coded font sizes or family names and custom CSS. Avoid italic UI labels and all-caps text. Ensure focus order follows the visible layout, controls show focus indicators, and no action relies on hover or color alone. Keep click targets comfortably sized, use single-click activation, and make every action keyboard-operable; verify with keyboard-only navigation, high-contrast mode, large text, and accessibility-name inspection. Check English UI copy follows HIG capitalization, short wording, and ellipsis conventions.

### Tests and dependencies

No new crates or system libraries are required. Unit tests in `src/notebook.rs` use temporary folders to verify nested discovery, ignored non-Markdown and hidden entries, symlink skipping where supported, deterministic ordering, empty folders, and unreadable root errors. Manual verification with `GSK_RENDERER=cairo cargo run` covers standard and narrow layouts, 1024×600, opening nested and empty folders, placeholder pages, toast feedback, `Ctrl+O`, keyboard-only use, high-contrast/large text, and accessible names/tooltips.

## Risks / Trade-offs

- [Synchronous scanning of a very large notebook can briefly block the UI] → Accept for this version; skip hidden/symlink entries and scan only on notebook open.
- [Note rows are display-only until the editor change lands] → Keep this change scoped and verify the shell only by opening folders and inspecting the index.
- [App icon artwork is not designed yet] → Use the bundled illustration for the initial placeholder and add proper app icon artwork in a separate design task.
- [Hidden or symlinked content is intentionally omitted] → Document the notebook folder expectations in README so behavior is predictable.
- [External filesystem changes are not observed while the app is open] → Reopening the notebook rescans from disk; file watching is out of scope.
