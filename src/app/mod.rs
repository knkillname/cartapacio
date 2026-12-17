//! GTK4 and libadwaita shell for Cartapacio.
//!
//! Builds the split-view window, header actions, Read/Edit page stack, status
//! pages, sidebar page and journal calendar views, and task view, then connects
//! window actions and input controllers.
//! Existing pages open in the rendered Read view by default; Edit is a
//! temporary secondary mode entered through the labelled Edit button or
//! `Ctrl+E`, exposing the inline title field and Markdown source editor.
//! Leaving Edit through Done or `Ctrl+E` flushes pending autosave changes
//! first and keeps Edit open with the save-failure banner if flushing fails.
//! Mutable UI state lives in [`ShellState`] behind `Rc<RefCell<...>>` on
//! [`ShellUi`]; handlers borrow it briefly, release the borrow before touching
//! widgets, and flush pending autosave edits before navigation or mutations.
//! The `transient` flags suppress callbacks triggered while code is
//! programmatically updating the editor, title field, or task toggle. Sidebar
//! rows are mirrored by index in `sidebar_entries`, which is the single source
//! of truth for mapping row activation and context menus back to paths.

use std::cell::RefCell;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::rc::{Rc, Weak};
use std::time::Duration;

use adw::prelude::*;
use chrono::{Datelike, NaiveDate};
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::FeatureSet;
use cartapacio::document::note::Note;
use cartapacio::document::preview::PreviewHeading;
use cartapacio::notebook::Notebook;
use cartapacio::notebook::config::NotebookConfig;
use cartapacio::notebook::links::NavigationHistory;
use cartapacio::notebook::settings::NotebookSettings;
use cartapacio::notebook::tasks::PendingTask;
use cartapacio::plugins::{JOURNAL_ID, ShellPluginSet};
use cartapacio::storage::preferences::{AppPreferences, PreferencesStore};
use cartapacio::storage::state::AppState;

mod connections;
mod dialogs;
mod manage;
mod pages;
mod plugins;
mod read_view;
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
use plugins::journal::calendar::JournalCalendarWidgets;
use sidebar::{SidebarEntry, SidebarExpansion};
use style::{apply_color_theme, install_css};
use widgets::{
    ContentPage, SidebarWidgets, build_content_page, build_content_stack, build_header_actions,
    build_main_menu_button, build_sidebar_list, build_sidebar_page,
};

const APP_ID: &str = "io.github.cartapacio.Cartapacio";
const CONTENT_MAX_WIDTH: i32 = 720;
const COMPACT_BREAKPOINT: &str = "max-width: 720sp";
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
    ("_Today's Journal", "win.today-journal"),
    ("_Journal for Date…", "win.journal-date"),
];
const MAIN_MENU_SETTINGS_ITEMS: [(&str, &str); 1] =
    [("_Notebook Settings…", "win.notebook-settings")];
const MAIN_MENU_PREFERENCES_ITEMS: [(&str, &str); 1] = [("_Preferences", "win.preferences")];
const MAIN_MENU_ABOUT_ITEMS: [(&str, &str); 1] = [("_About Cartapacio", "win.about")];
const AUTOSAVE_DELAY: Duration = Duration::from_millis(500);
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
    "x-office-calendar-symbolic",
    "checkbox-checked-symbolic",
    "checkbox-symbolic",
    "dialog-error-symbolic",
    "dialog-warning-symbolic",
    "document-open-symbolic",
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
    const fn dialog_title(self) -> &'static str {
        match self {
            Self::Open => "Open Notebook",
            Self::New => "New Notebook",
        }
    }

    const fn accept_label(self) -> &'static str {
        match self {
            Self::Open => "Open",
            Self::New => "Select",
        }
    }
}

/// Which page surface is currently shown for the open note.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ViewMode {
    /// Rendered, read-only page view.
    Read,
    /// Raw Markdown editor with inline title field.
    Edit,
}

impl ViewMode {
    /// Returns the page stack child name for this mode.
    const fn stack_child(self) -> &'static str {
        match self {
            Self::Read => "read",
            Self::Edit => "edit",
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
        Self {
            available: false,
            open: true,
        }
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
    /// Pending debounce timer for autosaving the editor body.
    autosave_source: Option<glib::SourceId>,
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
    read_view: gtk::TextView,
    read_surface: gtk::ScrolledWindow,
    read_layout: read_view::ReadLayout,
    note_title_entry: gtk::Entry,
    title_error_label: gtk::Label,
    save_banner: adw::Banner,
    edit_button: gtk::Button,
    edit_button_content: adw::ButtonContent,
    note_menu_button: gtk::MenuButton,
    back_button: gtk::Button,
    forward_button: gtk::Button,
    tasks_toggle: gtk::ToggleButton,
    toc_split: adw::OverlaySplitView,
    toc_toggle: gtk::ToggleButton,
    toc_panel: toc_panel::TocPanel,
    tasks_stack: gtk::Stack,
    tasks_list_view: gtk::ListView,
    task_row_cells: TaskRowCells,
    edit_action: gio::SimpleAction,
    new_note_action: gio::SimpleAction,
    back_action: gio::SimpleAction,
    forward_action: gio::SimpleAction,
    notebook_settings_action: gio::SimpleAction,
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
}

/// Header bar buttons and toggle built once and shared with [`ShellUi`].
struct HeaderActions {
    edit: gtk::Button,
    edit_content: adw::ButtonContent,
    new_note: gtk::Button,
    note_menu: gtk::MenuButton,
    back: gtk::Button,
    forward: gtk::Button,
    tasks: gtk::ToggleButton,
    toc: gtk::ToggleButton,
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

    register_accels(app);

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

    window.add_breakpoint(compact_breakpoint(&split_view, &toc_split));

    let toast_overlay = adw::ToastOverlay::new();
    toast_overlay.set_child(Some(&split_view));
    window.set_content(Some(&toast_overlay));

    let (edit_action, new_note_action, back_action, forward_action, notebook_settings_action) =
        initial_actions();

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
        read_view: content.read_view,
        read_surface: content.read_surface,
        read_layout: content.read_layout,
        note_title_entry: content.note_title_entry,
        title_error_label: content.title_error_label,
        save_banner: content.save_banner,
        edit_button: actions.edit,
        edit_button_content: actions.edit_content,
        note_menu_button: actions.note_menu,
        back_button: actions.back,
        forward_button: actions.forward,
        tasks_toggle: actions.tasks,
        toc_split,
        toc_toggle: actions.toc,
        toc_panel,
        tasks_stack: content.tasks_stack,
        tasks_list_view: content.tasks_list_view,
        task_row_cells: Rc::new(RefCell::new(HashMap::new())),
        edit_action,
        new_note_action,
        back_action,
        forward_action,
        notebook_settings_action,
        self_weak: weak.clone(),
        state: Rc::new(RefCell::new(build_shell_state(
            state_path,
            &loaded_state,
            preferences_store,
            app_preferences,
            preliminary_settings,
        ))),
    });

    connect_actions(&window, &ui);
    connect_editor_and_sidebar(&ui);
    connect_presentation_changes(&ui);

    connect_close_request(&window, &ui);

    ui.apply_shell_plugin_state();

    if loaded_state.maximized {
        window.set_maximized(true);
    }
    window.present();

    if let Some(last_notebook) = loaded_state.last_notebook {
        ui.restore_last_notebook(&last_notebook);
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
        autosave_source: None,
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
        toc_state: TocPanelState::default(),
        transient: TransientState::default(),
    }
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
}

/// Loads persisted app-wide preferences from outside notebooks.
fn load_preference_state() -> (PreferencesStore, AppPreferences) {
    let store = PreferencesStore::from_env();
    let preferences = store.load_app();
    (store, preferences)
}

/// Creates the window actions that start disabled until shell state enables them.
fn initial_actions() -> (
    gio::SimpleAction,
    gio::SimpleAction,
    gio::SimpleAction,
    gio::SimpleAction,
    gio::SimpleAction,
) {
    (
        disabled_action("edit-page"),
        disabled_action("new-note"),
        disabled_action("go-back"),
        disabled_action("go-forward"),
        disabled_action("notebook-settings"),
    )
}

/// Creates a window action that starts disabled until shell state enables it.
fn disabled_action(name: &str) -> gio::SimpleAction {
    let action = gio::SimpleAction::new(name, None);
    action.set_enabled(false);
    action
}

/// Cancels and clears a pending autosave timer stored in shell state.
fn cancel_autosave_source(state: &mut ShellState) {
    if let Some(source) = state.autosave_source.take() {
        source.remove();
    }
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

/// Builds the compact-width breakpoint collapsing both split views.
fn compact_breakpoint(
    split_view: &adw::NavigationSplitView,
    toc_split: &adw::OverlaySplitView,
) -> adw::Breakpoint {
    let breakpoint = adw::Breakpoint::new(
        adw::BreakpointCondition::parse(COMPACT_BREAKPOINT).expect("valid compact breakpoint"),
    );
    breakpoint.add_setters(&[(split_view, "collapsed", true)]);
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
fn action_button(label: &str, action: &str, suggested: bool) -> gtk::Button {
    let button = gtk::Button::with_label(label);
    if suggested {
        button.add_css_class("suggested-action");
    }
    button.set_action_name(Some(action));
    set_accessible_label(&button, label);
    button
}
