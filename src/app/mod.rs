//! GTK4 and libadwaita shell for Cartapacio.
//!
//! Builds the split-view window, header actions, Read/Edit page stack, status
//! pages, sidebar page and journal calendar views, and task view, then connects
//! window actions and input controllers.
//! Existing pages open in the rendered Read view by default; Edit is a
//! temporary secondary mode entered through the labelled Edit button or
//! `Ctrl+E`, exposing the inline title field and Markdown source editor.
//! Modified pages are saved explicitly on Done, `Ctrl+S`, navigation, window
//! close, or quit (leaving is equivalent to Done); there is no debounce
//! autosave. Save failures keep the editor open with the persistent Retry
//! banner. Mutable UI state lives in [`ShellState`] behind `Rc<RefCell<...>>`
//! on [`ShellUi`]; handlers borrow it briefly, release the borrow before
//! touching widgets, and flush pending edits before navigation or mutations.
//! The `transient` flags suppress callbacks triggered while code is
//! programmatically updating the editor, title field, or task toggle. Sidebar
//! rows are mirrored by index in `sidebar_entries`, which is the single source
//! of truth for mapping row activation and context menus back to paths.

use std::cell::RefCell;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::rc::{Rc, Weak};

use adw::prelude::*;
use chrono::{Datelike, NaiveDate};
use gtk::gio;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::FeatureSet;
use cartapacio::document::note::Note;
use cartapacio::document::preview::PreviewHeading;
use cartapacio::i18n::t;
use cartapacio::notebook::Notebook;
use cartapacio::notebook::config::NotebookConfig;
use cartapacio::notebook::links::NavigationHistory;
use cartapacio::notebook::settings::NotebookSettings;
use cartapacio::notebook::tasks::PendingTask;
use cartapacio::plugins::{JOURNAL_ID, ShellPluginSet};
use cartapacio::storage::preferences::{AppPreferences, PreferencesStore};
use cartapacio::storage::state::AppState;

mod code_background;
mod connections;
mod dialogs;
mod editor;
mod manage;
mod mnemonics;
mod pages;
mod plugins;
mod read_view;
mod resources;
mod shell;
mod sidebar;
mod style;
#[cfg(test)]
mod tests;
mod toc_panel;
mod widgets;

use connections::{
    connect_actions, connect_close_request, connect_editor_and_sidebar,
    connect_presentation_changes,
};
use mnemonics::mnemonic_button;
use plugins::journal::calendar::JournalCalendarWidgets;
use sidebar::{SidebarEntry, SidebarExpansion};
use style::{apply_color_theme, install_css};
use widgets::{
    ContentPage, SidebarWidgets, build_content_page, build_content_stack, build_header_actions,
    build_main_menu_button, build_sidebar_list, build_sidebar_page,
};

const APP_ID: &str = "io.github.cartapacio.Cartapacio";
const CONTENT_MAX_WIDTH: i32 = 720;
const SIDEBAR_COMPACT_MAX_SP: u32 = 720;
const TOC_OVERLAY_MAX_SP: u32 = 900;
const MIN_SIDEBAR_WIDTH: f64 = 200.0;
const MAX_SIDEBAR_WIDTH: f64 = 300.0;
const ILLUSTRATION_BYTES: &[u8] = include_bytes!("../../assets/notebook-illustration.svg");
const NOTE_MENU_ITEMS: [(&str, &str); 3] = [
    ("_Move…", "move-note"),
    ("_Properties", "properties"),
    ("_Delete", "delete-note"),
];
const MAIN_MENU_NOTEBOOK_ITEMS: [(&str, &str); 2] = [
    ("_Open Notebook…", "win.open-notebook"),
    ("_New Notebook…", "win.new-notebook"),
];
const MAIN_MENU_JOURNAL_ITEMS: [(&str, &str); 2] = [
    ("_Today’s Journal", "win.today-journal"),
    ("_Journal for Date…", "win.journal-date"),
];
const MAIN_MENU_SETTINGS_ITEMS: [(&str, &str); 1] =
    [("Notebook _Settings", "win.notebook-settings")];
const MAIN_MENU_PREFERENCES_ITEMS: [(&str, &str); 1] = [("_Preferences", "win.preferences")];
const MAIN_MENU_ABOUT_ITEMS: [(&str, &str); 1] = [("_About Cartapacio", "win.about")];
const REQUIRED_ICONS: &[&str] = &[
    "open-menu-symbolic",
    "document-new-symbolic",
    "document-edit-symbolic",
    "object-select-symbolic",
    "pan-down-symbolic",
    "pan-end-symbolic",
    "go-previous-symbolic",
    "go-next-symbolic",
    "view-list-symbolic",
    "view-grid-symbolic",
    "x-office-calendar-symbolic",
    "checkbox-checked-symbolic",
    "checkbox-symbolic",
    "dialog-error-symbolic",
    "dialog-warning-symbolic",
    "window-close-symbolic",
    "folder-symbolic",
    "text-x-generic-symbolic",
    APP_ID,
];

/// Registers the bundled app icon resource and falls back to Adwaita if required icons are missing.
///
/// Some container or minimal-desktop environments lack a complete inherited
/// icon theme; switching to `Adwaita` in that case keeps symbolic header icons
/// and status placeholders visible.
fn ensure_icon_theme_fallback() {
    gio::resources_register_include!("cartapacio.gresource")
        .expect("bundled application icon resource is valid");
    let Some(display) = gtk::gdk::Display::default() else {
        return;
    };
    let theme = gtk::IconTheme::for_display(&display);
    theme.add_resource_path("/io/github/cartapacio/Cartapacio/icons");
    if REQUIRED_ICONS.iter().any(|name| !theme.has_icon(name))
        && let Some(settings) = gtk::Settings::default()
    {
        settings.set_gtk_icon_theme_name(Some("Adwaita"));
    }
    gtk::Window::set_default_icon_name(APP_ID);
}

/// Whether the folder chooser opens an existing notebook or creates a new one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FolderPurpose {
    /// Open any folder as a notebook, including one that already has notes.
    Open,
    /// Accept a new folder only when it contains no Markdown notes.
    New,
}

impl FolderPurpose {
    fn dialog_title(self) -> String {
        match self {
            Self::Open => t("Open Notebook"),
            Self::New => t("New Notebook"),
        }
    }

    fn accept_label(self) -> String {
        match self {
            Self::Open => t("Open"),
            Self::New => t("Select"),
        }
    }
}

/// Returns the localized tooltip for the table-of-contents toggle.
fn toc_toggle_tooltip() -> String {
    t("Table of Contents (F9)")
}

/// Returns the localized label for one static menu msgid.
fn menu_label(label: &'static str) -> String {
    match label {
        "_Move…" => t("_Move…"),
        "_Properties" => t("_Properties"),
        "_Delete" => t("_Delete"),
        "_New Subpage" => t("_New Subpage"),
        "_Rename…" => t("_Rename…"),
        "_Open Notebook…" => t("_Open Notebook…"),
        "_New Notebook…" => t("_New Notebook…"),
        "_Today’s Journal" => t("_Today’s Journal"),
        "_Journal for Date…" => t("_Journal for Date…"),
        "Notebook _Settings" => t("Notebook _Settings"),
        "_Preferences" => t("_Preferences"),
        "_About Cartapacio" => t("_About Cartapacio"),
        other => other.to_owned(),
    }
}

/// Which page surface is currently shown for the open note.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ViewMode {
    /// Rendered, read-only page view.
    Read,
    /// Raw Markdown editor with inline title field.
    Edit,
    /// Temporary Resource Explorer mode for the open page.
    Resources,
}

impl ViewMode {
    /// Returns the page stack child name for this mode.
    const fn stack_child(self) -> &'static str {
        match self {
            Self::Read => "read",
            Self::Edit => "edit",
            Self::Resources => "resources",
        }
    }
}

/// Which navigation view the sidebar currently shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum SidebarView {
    /// Flattened notebook page tree.
    #[default]
    Tree,
    /// Month calendar of journal entry days.
    Journal,
}

impl SidebarView {
    /// Returns the sidebar stack child name for this view.
    const fn stack_name(self) -> &'static str {
        match self {
            Self::Tree => "tree",
            Self::Journal => "journal",
        }
    }
}

/// Navigation direction for history actions.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HistoryDirection {
    /// Navigate to the previous note.
    Back,
    /// Navigate to the next note.
    Forward,
}

/// Re-entrancy guards for inline title callbacks.
#[derive(Debug, Default)]
struct TitleTransientState {
    /// Set while programmatically replacing the inline title field text.
    updating: bool,
    /// Set during a title commit so focus transitions do not re-enter rename handling.
    committing: bool,
}

/// Toggle currently being synchronized programmatically.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SyncingToggle {
    /// Header bar Tasks toggle.
    Tasks,
    /// Sidebar journal calendar toggle.
    Journal,
    /// Header bar table-of-contents toggle.
    Toc,
    /// Header bar Resources mode toggle.
    Resources,
}

/// Re-entrancy guards for callbacks caused by programmatic widget updates.
#[derive(Debug, Default)]
struct TransientState {
    /// Set while loading note text into the editor so `changed` is not treated as an edit.
    loading_note: bool,
    /// Guards for the inline title field and its commit flow.
    title: TitleTransientState,
    /// Toggle whose programmatic update must not trigger its user handler.
    syncing_toggle: Option<SyncingToggle>,
}

/// Shared slot holding the currently bound task for one recycled list-row checkbox.
type TaskCell = Rc<RefCell<Option<PendingTask>>>;
/// Map from checkbox widget address to its bound task cell.
type TaskRowCells = Rc<RefCell<HashMap<usize, TaskCell>>>;

/// Availability and user visibility state for the right-hand contents panel.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct TocPanelState {
    /// Whether the active Read page has capability-provided contents entries.
    available: bool,
    /// Whether the user has left the contents panel expanded.
    open: bool,
}

impl Default for TocPanelState {
    fn default() -> Self {
        Self::from_persisted(true)
    }
}

impl TocPanelState {
    /// Builds the initial panel state from the persisted visibility flag.
    const fn from_persisted(open: bool) -> Self {
        Self {
            available: false,
            open,
        }
    }
}

/// Visibility bit set for the five contextual header control groups.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct HeaderGroups(u8);

impl HeaderGroups {
    /// Back and forward navigation buttons.
    const NAVIGATION: Self = Self(1 << 0);
    /// New Page creation button.
    const CREATION: Self = Self(1 << 1);
    /// Page Menu actions.
    const PAGE: Self = Self(1 << 2);
    /// Tasks and Contents view toggles.
    const VIEW: Self = Self(1 << 3);
    /// Edit/Done mode button.
    const MODE: Self = Self(1 << 4);

    /// Creates an empty group visibility set.
    const fn empty() -> Self {
        Self(0)
    }

    /// Adds `group` when `visible` is true.
    const fn maybe(self, group: Self, visible: bool) -> Self {
        if visible {
            Self(self.0 | group.0)
        } else {
            self
        }
    }

    /// Reports whether `group` is visible.
    const fn has(self, group: Self) -> bool {
        self.0 & group.0 != 0
    }

    /// Reports whether both adjacent groups are visible.
    const fn between(self, left: Self, right: Self) -> bool {
        self.has(left) && self.has(right)
    }
}

/// Mutable shell state independent of GTK widget lifetimes.
///
/// Widget callbacks mutate this through [`ShellUi::state`]; borrows are kept
/// short and never held across widget calls that could synchronously invoke
/// another callback.
struct ShellState {
    /// Currently scanned notebook tree.
    notebook: Option<Notebook>,
    /// Persisted state file path, if environment variables resolve one.
    state_path: Option<PathBuf>,
    /// Last non-maximized window dimensions preserved while maximized.
    normal_width: i32,
    /// Last non-maximized window height preserved while maximized.
    normal_height: i32,
    /// Absolute path of the open note, including when loading it failed.
    selected_note: Option<PathBuf>,
    /// Parsed content or in-memory draft of the open page, absent when opening failed.
    note: Option<Note>,
    /// Whether the open page is an implicit directory page without a content file yet.
    draft: bool,
    /// Active Read or Edit mode.
    view_mode: ViewMode,
    /// Latest save-failure message shown by the page banner.
    save_error: Option<String>,
    /// Sidebar entries parallel to list row indexes.
    sidebar_entries: Vec<SidebarEntry>,
    /// In-session collapsed state for sidebar page branches.
    sidebar_expansion: SidebarExpansion,
    /// Back/forward note navigation history.
    history: NavigationHistory,
    /// Whether the tasks view is currently active.
    showing_tasks: bool,
    /// Snapshot of pending tasks currently displayed in the tasks view.
    pending_tasks: Vec<PendingTask>,
    /// Sidebar navigation view requested by the user.
    sidebar_view: SidebarView,
    /// First day of the month displayed by the sidebar journal calendar.
    journal_month: NaiveDate,
    /// App-wide capability preferences and their persistence location.
    preferences_store: PreferencesStore,
    /// App-wide preferences persisted outside notebooks.
    preferences: AppPreferences,
    /// Active notebook configuration values, or defaults without a notebook.
    notebook_config: NotebookConfig,
    /// Effective settings after applying the active notebook's overrides.
    notebook_settings: NotebookSettings,
    /// Resolved active capabilities for the current effective preference state.
    features: FeatureSet,
    /// Resolved active shell plugins for the current effective preference state.
    plugins: ShellPluginSet,
    /// Heading metadata from the latest Read view render.
    preview_headings: Vec<PreviewHeading>,
    /// Availability and user visibility state for the contents side panel.
    toc_state: TocPanelState,
    /// Callback re-entrancy guards.
    transient: TransientState,
}

/// Main window widgets, actions, and shared state passed to UI callbacks.
struct ShellUi {
    window: adw::ApplicationWindow,
    toast_overlay: adw::ToastOverlay,
    sidebar_list: gtk::ListBox,
    sidebar_stack: gtk::Stack,
    journal_toggle: gtk::ToggleButton,
    journal_calendar: JournalCalendarWidgets,
    main_menu_button: gtk::MenuButton,
    content_stack: gtk::Stack,
    window_title: adw::WindowTitle,
    note_error_page: adw::StatusPage,
    editor_stack: gtk::Stack,
    editor_view: gtk::TextView,
    editor_session: editor::EditorSession,
    read_view: gtk::TextView,
    read_surface: gtk::ScrolledWindow,
    read_layout: read_view::ReadLayout,
    note_title_entry: gtk::Entry,
    title_error_label: gtk::Label,
    save_banner: adw::Banner,
    edit_button: gtk::Button,
    edit_button_content: adw::ButtonContent,
    new_note_button: gtk::Button,
    note_menu_button: gtk::MenuButton,
    back_button: gtk::Button,
    forward_button: gtk::Button,
    tasks_toggle: gtk::ToggleButton,
    toc_split: adw::OverlaySplitView,
    toc_toggle: gtk::ToggleButton,
    resources_toggle: gtk::ToggleButton,
    resources: resources::ResourceExplorer,
    toc_panel: toc_panel::TocPanel,
    header_separators: HeaderSeparators,
    tasks_stack: gtk::Stack,
    tasks_list_view: gtk::ListView,
    task_row_cells: TaskRowCells,
    edit_action: gio::SimpleAction,
    new_note_action: gio::SimpleAction,
    back_action: gio::SimpleAction,
    forward_action: gio::SimpleAction,
    notebook_settings_action: gio::SimpleAction,
    properties_action: gio::SimpleAction,
    toc_action: gio::SimpleAction,
    self_weak: Weak<Self>,
    state: Rc<RefCell<ShellState>>,
}

/// Widgets created for the main content stack before being moved into [`ShellUi`].
struct ContentWidgets {
    stack: gtk::Stack,
    window_title: adw::WindowTitle,
    note_error_page: adw::StatusPage,
    editor_stack: gtk::Stack,
    editor_view: gtk::TextView,
    read_view: gtk::TextView,
    read_surface: gtk::ScrolledWindow,
    read_layout: read_view::ReadLayout,
    note_title_entry: gtk::Entry,
    title_error_label: gtk::Label,
    save_banner: adw::Banner,
    tasks_stack: gtk::Stack,
    tasks_list_view: gtk::ListView,
    resources: resources::ResourceExplorer,
}

/// Header bar buttons, toggle, and group separators built once for [`ShellUi`].
struct HeaderActions {
    edit: gtk::Button,
    edit_content: adw::ButtonContent,
    new_note: gtk::Button,
    note_menu: gtk::MenuButton,
    back: gtk::Button,
    forward: gtk::Button,
    tasks: gtk::ToggleButton,
    toc: gtk::ToggleButton,
    resources: gtk::ToggleButton,
    separators: HeaderSeparators,
}

/// Header bar separators placed between contextual control groups.
struct HeaderSeparators {
    navigation_creation: gtk::Separator,
    creation_page: gtk::Separator,
    page_view: gtk::Separator,
    view_mode: gtk::Separator,
}

impl HeaderSeparators {
    /// Shows each separator only when both adjacent control groups are visible.
    fn sync_visibility(&self, groups: HeaderGroups) {
        self.navigation_creation
            .set_visible(groups.between(HeaderGroups::NAVIGATION, HeaderGroups::CREATION));
        self.creation_page
            .set_visible(groups.between(HeaderGroups::CREATION, HeaderGroups::PAGE));
        self.page_view
            .set_visible(groups.between(HeaderGroups::PAGE, HeaderGroups::VIEW));
        self.view_mode
            .set_visible(groups.between(HeaderGroups::VIEW, HeaderGroups::MODE));
    }
}

/// Window actions created at startup and enabled or disabled by shell state.
struct WindowActions {
    edit: gio::SimpleAction,
    new_note: gio::SimpleAction,
    back: gio::SimpleAction,
    forward: gio::SimpleAction,
    notebook_settings: gio::SimpleAction,
    properties: gio::SimpleAction,
    toc: gio::SimpleAction,
}

/// Builds the Cartapacio window, restores persisted state, and presents the application.
///
/// Startup wires all window actions and input controllers, restores the last
/// notebook from disk if present, and presents the window using saved
/// geometry. Any failure to reopen the last notebook is reported as a toast
/// while leaving the shell usable.
pub fn build_ui(app: &adw::Application) {
    ensure_icon_theme_fallback();
    install_css();
    let state_path = AppState::path();
    let loaded_state = state_path
        .as_deref()
        .map_or_else(AppState::default, AppState::load);
    let (preferences_store, app_preferences) = load_preference_state();
    apply_color_theme(app_preferences.color_theme());
    let preliminary_settings =
        NotebookSettings::resolve(app_preferences.requested(), &NotebookConfig::default());

    register_actions(app);

    let window = build_main_window(app, &loaded_state);

    let sidebar_list = build_sidebar_list();
    let initial_journal_enabled = preliminary_settings.plugins().is_active(JOURNAL_ID);
    let menu_button = build_main_menu_button(initial_journal_enabled);
    let SidebarWidgets {
        page: sidebar_page,
        stack: sidebar_stack,
        journal_toggle,
        calendar: journal_calendar,
    } = build_sidebar_page(&sidebar_list, &menu_button);

    let content = build_content_stack();
    let actions = build_header_actions();
    let ContentPage {
        page: content_page,
        toc_split,
        toc_panel,
    } = build_content_page(&content.stack, &content.window_title, &actions);

    let split_view = adw::NavigationSplitView::new();
    split_view.set_sidebar(Some(&sidebar_page));
    split_view.set_content(Some(&content_page));
    split_view.set_min_sidebar_width(MIN_SIDEBAR_WIDTH);
    split_view.set_max_sidebar_width(MAX_SIDEBAR_WIDTH);

    window.add_breakpoint(sidebar_compact_breakpoint(&split_view));
    window.add_breakpoint(toc_overlay_breakpoint(&toc_split));

    let toast_overlay = adw::ToastOverlay::new();
    toast_overlay.set_child(Some(&split_view));
    window.set_content(Some(&toast_overlay));

    let WindowActions {
        edit: edit_action,
        new_note: new_note_action,
        back: back_action,
        forward: forward_action,
        notebook_settings: notebook_settings_action,
        properties: properties_action,
        toc: toc_action,
    } = initial_actions();

    let ui = Rc::new_cyclic(|weak| ShellUi {
        window: window.clone(),
        toast_overlay,
        sidebar_list,
        sidebar_stack,
        journal_toggle,
        journal_calendar,
        main_menu_button: menu_button,
        content_stack: content.stack,
        window_title: content.window_title,
        note_error_page: content.note_error_page,
        editor_stack: content.editor_stack,
        editor_view: content.editor_view,
        editor_session: editor::EditorSession::new(),
        read_view: content.read_view,
        read_surface: content.read_surface,
        read_layout: content.read_layout,
        note_title_entry: content.note_title_entry,
        title_error_label: content.title_error_label,
        save_banner: content.save_banner,
        edit_button: actions.edit,
        edit_button_content: actions.edit_content,
        new_note_button: actions.new_note,
        note_menu_button: actions.note_menu,
        back_button: actions.back,
        forward_button: actions.forward,
        tasks_toggle: actions.tasks,
        toc_split,
        toc_toggle: actions.toc,
        resources_toggle: actions.resources,
        resources: content.resources,
        toc_panel,
        header_separators: actions.separators,
        tasks_stack: content.tasks_stack,
        tasks_list_view: content.tasks_list_view,
        task_row_cells: Rc::new(RefCell::new(HashMap::new())),
        edit_action,
        new_note_action,
        back_action,
        forward_action,
        notebook_settings_action,
        properties_action,
        toc_action,
        self_weak: weak.clone(),
        state: Rc::new(RefCell::new(build_shell_state(
            state_path,
            &loaded_state,
            preferences_store,
            app_preferences,
            preliminary_settings,
        ))),
    });

    finish_shell_startup(&window, &ui, &loaded_state);
}

/// Wires shell callbacks, presents the window, and restores the last notebook.
fn finish_shell_startup(
    window: &adw::ApplicationWindow,
    ui: &Rc<ShellUi>,
    loaded_state: &AppState,
) {
    connect_actions(window, ui);
    connect_editor_and_sidebar(ui);
    connect_presentation_changes(ui);
    connect_close_request(window, ui);
    ui.apply_shell_plugin_state();
    if loaded_state.maximized {
        window.set_maximized(true);
    }
    window.present();
    if let Some(last_notebook) = loaded_state.last_notebook.as_deref() {
        ui.restore_last_notebook(last_notebook);
    }
}

/// Builds the main application window using persisted geometry.
fn build_main_window(app: &adw::Application, loaded_state: &AppState) -> adw::ApplicationWindow {
    adw::ApplicationWindow::builder()
        .application(app)
        .title("Cartapacio")
        .default_width(loaded_state.window_width)
        .default_height(loaded_state.window_height)
        .build()
}

/// Builds initial shell state from persisted window geometry and preferences.
fn build_shell_state(
    state_path: Option<PathBuf>,
    loaded_state: &AppState,
    preferences_store: PreferencesStore,
    app_preferences: AppPreferences,
    settings: NotebookSettings,
) -> ShellState {
    let features = settings.features();
    let plugins = settings.plugins();
    ShellState {
        notebook: None,
        state_path,
        normal_width: loaded_state.window_width,
        normal_height: loaded_state.window_height,
        selected_note: None,
        note: None,
        draft: false,
        view_mode: ViewMode::Read,
        save_error: None,
        sidebar_entries: Vec::new(),
        sidebar_expansion: SidebarExpansion::default(),
        history: NavigationHistory::default(),
        showing_tasks: false,
        pending_tasks: Vec::new(),
        sidebar_view: SidebarView::Tree,
        journal_month: current_local_month(),
        preferences_store,
        preferences: app_preferences,
        notebook_config: NotebookConfig::default(),
        notebook_settings: settings,
        features,
        plugins,
        preview_headings: Vec::new(),
        toc_state: TocPanelState::from_persisted(loaded_state.toc_open),
        transient: TransientState::default(),
    }
}

/// Registers application actions and their keyboard accelerators.
fn register_actions(app: &adw::Application) {
    register_accels(app);
    register_app_actions(app);
}

/// Registers standard application keyboard accelerators.
fn register_accels(app: &adw::Application) {
    app.set_accels_for_action("win.open-notebook", &["<Control>o"]);
    app.set_accels_for_action("win.new-note", &["<Control>n"]);
    app.set_accels_for_action("win.save-note", &["<Control>s"]);
    app.set_accels_for_action("win.go-back", &["<Alt>Left"]);
    app.set_accels_for_action("win.go-forward", &["<Alt>Right"]);
    app.set_accels_for_action("win.edit-page", &["<Control>e"]);
    app.set_accels_for_action("win.preferences", &["<Control>comma"]);
    app.set_accels_for_action("win.toggle-toc", &["F9"]);
    app.set_accels_for_action("win.properties", &["<Alt>Return"]);
    app.set_accels_for_action("win.close-window", &["<Control>w"]);
}

/// Registers the application-level quit action once, closing the primary window normally.
fn register_app_actions(app: &adw::Application) {
    if app.lookup_action("quit").is_some() {
        return;
    }
    let quit = gio::SimpleAction::new("quit", None);
    let app_weak = app.downgrade();
    quit.connect_activate(move |_, _| {
        if let Some(app) = app_weak.upgrade()
            && let Some(window) = app.active_window()
        {
            window.close();
        }
    });
    app.add_action(&quit);
    app.set_accels_for_action("app.quit", &["<Control>q"]);
}

/// Loads persisted app-wide preferences from outside notebooks.
fn load_preference_state() -> (PreferencesStore, AppPreferences) {
    let store = PreferencesStore::from_env();
    let preferences = store.load_app();
    (store, preferences)
}

/// Creates the window actions that start disabled until shell state enables them.
fn initial_actions() -> WindowActions {
    WindowActions {
        edit: disabled_action("edit-page"),
        new_note: disabled_action("new-note"),
        back: disabled_action("go-back"),
        forward: disabled_action("go-forward"),
        notebook_settings: disabled_action("notebook-settings"),
        properties: disabled_action("properties"),
        toc: disabled_action("toggle-toc"),
    }
}

/// Creates a window action that starts disabled until shell state enables it.
fn disabled_action(name: &str) -> gio::SimpleAction {
    let action = gio::SimpleAction::new(name, None);
    action.set_enabled(false);
    action
}

/// Returns whether an editor buffer differs from its loaded saved baseline.
fn buffer_is_modified(buffer: &str, baseline: &str) -> bool {
    buffer != baseline
}

/// Returns the primary menu's main-section label/action items for plugin state.
fn main_menu_items(journal_enabled: bool) -> Vec<(&'static str, &'static str)> {
    let mut items = Vec::with_capacity(5);
    items.extend(MAIN_MENU_NOTEBOOK_ITEMS);
    if journal_enabled {
        items.extend(MAIN_MENU_JOURNAL_ITEMS);
    }
    items.extend(MAIN_MENU_SETTINGS_ITEMS);
    items
}

/// Returns the first day of the current local month.
fn current_local_month() -> NaiveDate {
    let today = chrono::Local::now().date_naive();
    NaiveDate::from_ymd_opt(today.year(), today.month(), 1).unwrap_or(today)
}

/// Returns whether the header page menu, including Properties, is available.
const fn page_menu_available(has_note: bool, showing_tasks: bool) -> bool {
    has_note && !showing_tasks
}

/// Returns whether the Notebook Settings action is enabled for the active notebook.
const fn notebook_settings_action_enabled(has_notebook: bool) -> bool {
    has_notebook
}

/// Returns whether the header table-of-contents toggle is available.
const fn toc_toggle_available(
    has_note: bool,
    showing_tasks: bool,
    mode: ViewMode,
    toc_available: bool,
) -> bool {
    has_note && !showing_tasks && matches!(mode, ViewMode::Read) && toc_available
}

/// Returns whether the header Resources mode toggle is available.
const fn resources_toggle_available(has_note: bool, showing_tasks: bool, mode: ViewMode) -> bool {
    has_note && !showing_tasks && matches!(mode, ViewMode::Read | ViewMode::Resources)
}

/// Builds a max-width breakpoint condition for adaptive shell layout.
fn breakpoint_condition(max_width_sp: u32) -> adw::BreakpointCondition {
    adw::BreakpointCondition::parse(&format!("max-width: {max_width_sp}sp"))
        .expect("valid max-width breakpoint")
}

/// Builds the compact-width breakpoint that collapses the left navigation sidebar.
fn sidebar_compact_breakpoint(split_view: &adw::NavigationSplitView) -> adw::Breakpoint {
    let breakpoint = adw::Breakpoint::new(breakpoint_condition(SIDEBAR_COMPACT_MAX_SP));
    breakpoint.add_setters(&[(split_view, "collapsed", true)]);
    breakpoint
}

/// Builds the medium-width breakpoint that turns Contents into an overlay.
fn toc_overlay_breakpoint(toc_split: &adw::OverlaySplitView) -> adw::Breakpoint {
    let breakpoint = adw::Breakpoint::new(breakpoint_condition(TOC_OVERLAY_MAX_SP));
    breakpoint.add_setters(&[(toc_split, "collapsed", true)]);
    breakpoint
}

/// Returns whether the right-hand table-of-contents side panel is shown.
const fn toc_panel_visible(toggle_available: bool, toc_open: bool) -> bool {
    toggle_available && toc_open
}

/// Reports whether a path exists as a regular non-symlink file.
fn is_regular_file(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .is_ok_and(|metadata| metadata.is_file() && !metadata.file_type().is_symlink())
}

/// Reports whether a path exists as a real non-symlink directory.
fn is_real_directory(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .is_ok_and(|metadata| metadata.is_dir() && !metadata.file_type().is_symlink())
}

/// Sets the accessible label property used by screen readers for an icon or text control.
fn set_accessible_label(widget: &impl IsA<gtk::Accessible>, label: &str) {
    widget.update_property(&[gtk::accessible::Property::Label(label)]);
}

/// Builds a labelled button bound to a window action with an accessible name.
fn action_button(
    label: &str,
    mnemonic: Option<char>,
    action: &str,
    suggested: bool,
) -> gtk::Button {
    let button = mnemonic_button(label, mnemonic);
    if suggested {
        button.add_css_class("suggested-action");
    }
    button.set_action_name(Some(action));
    button
}
