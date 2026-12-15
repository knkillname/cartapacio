//! GTK4 and libadwaita shell for Cartapacio.
//!
//! Builds the split-view window, header actions, Read/Edit page stack, status
//! pages, and task view, then connects window actions and input controllers.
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
use chrono::Local;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::{FeatureSet, PageContext, PageExtraAction, RequestedPreferences};
use cartapacio::links::{LinkError, LinkTarget, NavigationHistory, resolve_link};
use cartapacio::markdown::parse_markdown_with;
use cartapacio::note::{Note, NoteError, load_note, save_new_note, save_note};
use cartapacio::notebook::{
    Notebook, PageChange, next_unnamed_base, page_base_from_content, page_content_path,
    page_display_title, remap_content_path, rename_page, scan_notebook, unnamed_page_number,
};
use cartapacio::preferences::PreferencesStore;
use cartapacio::preview::{PreviewContext, PreviewHeading, render_document_with_context};
use cartapacio::state::AppState;
use cartapacio::tasks::PendingTask;

mod extras;
mod journal_ui;
mod manage;
mod preferences;
mod preview_view;
mod properties;
mod sidebar;
mod tasks_ui;

use preview_view::{apply_preview, link_destination_at_iter, link_destination_at_position};
use sidebar::{SidebarEntry, page_base_at, rebuild_sidebar};
use tasks_ui::{build_tasks_page, connect_tasks_ui};

const APP_ID: &str = "io.github.cartapacio.Cartapacio";
const CONTENT_MAX_WIDTH: i32 = 720;
const COMPACT_BREAKPOINT: &str = "max-width: 720sp";
const MIN_SIDEBAR_WIDTH: f64 = 200.0;
const MAX_SIDEBAR_WIDTH: f64 = 300.0;
const ILLUSTRATION_BYTES: &[u8] = include_bytes!("../assets/notebook-illustration.svg");
const NOTE_MENU_ITEMS: [(&str, &str); 3] = [
    ("_Move…", "move-note"),
    ("_Properties", "properties"),
    ("_Delete", "delete-note"),
];
const AUTOSAVE_DELAY: Duration = Duration::from_millis(500);
const REQUIRED_ICONS: &[&str] = &[
    "open-menu-symbolic",
    "document-new-symbolic",
    "document-edit-symbolic",
    "object-select-symbolic",
    "go-previous-symbolic",
    "go-next-symbolic",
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

/// Re-entrancy guards for callbacks caused by programmatic widget updates.
#[derive(Debug, Default)]
struct TransientState {
    /// Set while loading note text into the editor so `changed` is not treated as an edit.
    loading_note: bool,
    /// Guards for the inline title field and its commit flow.
    title: TitleTransientState,
    /// Set while syncing the tasks toggle so its `toggled` handler does not run.
    updating_tasks_toggle: bool,
}

/// Shared slot holding the currently bound task for one recycled list-row checkbox.
type TaskCell = Rc<RefCell<Option<PendingTask>>>;
/// Map from checkbox widget address to its bound task cell.
type TaskRowCells = Rc<RefCell<HashMap<usize, TaskCell>>>;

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
    /// Back/forward note navigation history.
    history: NavigationHistory,
    /// Whether the tasks view is currently active.
    showing_tasks: bool,
    /// Snapshot of pending tasks currently displayed in the tasks view.
    pending_tasks: Vec<PendingTask>,
    /// App-wide capability preferences and their persistence location.
    preferences_store: PreferencesStore,
    /// Requested capability states persisted outside notebooks.
    preferences: RequestedPreferences,
    /// Resolved active capabilities for the current preference state.
    features: FeatureSet,
    /// Heading metadata from the latest Read view render.
    preview_headings: Vec<PreviewHeading>,
    /// Callback re-entrancy guards.
    transient: TransientState,
}

/// Main window widgets, actions, and shared state passed to UI callbacks.
struct ShellUi {
    window: adw::ApplicationWindow,
    toast_overlay: adw::ToastOverlay,
    sidebar_list: gtk::ListBox,
    content_stack: gtk::Stack,
    window_title: adw::WindowTitle,
    note_error_page: adw::StatusPage,
    editor_stack: gtk::Stack,
    editor_view: gtk::TextView,
    read_view: gtk::TextView,
    page_extras_before: gtk::Box,
    page_extras_after: gtk::Box,
    read_title_label: gtk::Label,
    note_title_entry: gtk::Entry,
    title_error_label: gtk::Label,
    save_banner: adw::Banner,
    edit_button: gtk::Button,
    edit_button_content: adw::ButtonContent,
    note_menu_button: gtk::MenuButton,
    back_button: gtk::Button,
    forward_button: gtk::Button,
    tasks_toggle: gtk::ToggleButton,
    tasks_stack: gtk::Stack,
    tasks_list_view: gtk::ListView,
    task_row_cells: TaskRowCells,
    edit_action: gio::SimpleAction,
    new_note_action: gio::SimpleAction,
    new_folder_action: gio::SimpleAction,
    back_action: gio::SimpleAction,
    forward_action: gio::SimpleAction,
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
    page_extras_before: gtk::Box,
    page_extras_after: gtk::Box,
    read_title_label: gtk::Label,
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
}

/// Builds the Cartapacio window, restores persisted state, and presents the application.
///
/// Startup wires all window actions and input controllers, restores the last
/// notebook from disk if present, and presents the window using saved
/// geometry. Any failure to reopen the last notebook is reported as a toast
/// while leaving the shell usable.
pub fn build_ui(app: &adw::Application) {
    ensure_icon_theme_fallback();
    let state_path = AppState::path();
    let loaded_state = state_path
        .as_deref()
        .map_or_else(AppState::default, AppState::load);
    let (preferences_store, requested_preferences, features) = load_capability_state();

    register_accels(app);

    let window = adw::ApplicationWindow::builder()
        .application(app)
        .title("Cartapacio")
        .default_width(loaded_state.window_width)
        .default_height(loaded_state.window_height)
        .build();

    let sidebar_list = build_sidebar_list();
    let menu_button = build_main_menu_button();
    let sidebar_page = build_sidebar_page(&sidebar_list, &menu_button);

    let content = build_content_stack();
    let actions = build_header_actions();
    let content_page = build_content_page(&content.stack, &content.window_title, &actions);

    let split_view = adw::NavigationSplitView::new();
    split_view.set_sidebar(Some(&sidebar_page));
    split_view.set_content(Some(&content_page));
    split_view.set_min_sidebar_width(MIN_SIDEBAR_WIDTH);
    split_view.set_max_sidebar_width(MAX_SIDEBAR_WIDTH);

    let breakpoint = adw::Breakpoint::new(
        adw::BreakpointCondition::parse(COMPACT_BREAKPOINT).expect("valid compact breakpoint"),
    );
    breakpoint.add_setters(&[(&split_view, "collapsed", true)]);
    window.add_breakpoint(breakpoint);

    let toast_overlay = adw::ToastOverlay::new();
    toast_overlay.set_child(Some(&split_view));
    window.set_content(Some(&toast_overlay));

    let (edit_action, new_note_action, new_folder_action, back_action, forward_action) =
        initial_actions();

    let ui = Rc::new_cyclic(|weak| ShellUi {
        window: window.clone(),
        toast_overlay,
        sidebar_list,
        content_stack: content.stack,
        window_title: content.window_title,
        note_error_page: content.note_error_page,
        editor_stack: content.editor_stack,
        editor_view: content.editor_view,
        read_view: content.read_view,
        page_extras_before: content.page_extras_before,
        page_extras_after: content.page_extras_after,
        read_title_label: content.read_title_label,
        note_title_entry: content.note_title_entry,
        title_error_label: content.title_error_label,
        save_banner: content.save_banner,
        edit_button: actions.edit,
        edit_button_content: actions.edit_content,
        note_menu_button: actions.note_menu,
        back_button: actions.back,
        forward_button: actions.forward,
        tasks_toggle: actions.tasks,
        tasks_stack: content.tasks_stack,
        tasks_list_view: content.tasks_list_view,
        task_row_cells: Rc::new(RefCell::new(HashMap::new())),
        edit_action,
        new_note_action,
        new_folder_action,
        back_action,
        forward_action,
        self_weak: weak.clone(),
        state: Rc::new(RefCell::new(ShellState {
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
            history: NavigationHistory::default(),
            showing_tasks: false,
            pending_tasks: Vec::new(),
            preferences_store,
            preferences: requested_preferences,
            features,
            preview_headings: Vec::new(),
            transient: TransientState::default(),
        })),
    });

    connect_actions(&window, &ui);
    connect_editor_and_sidebar(&ui);
    connect_presentation_changes(&ui);

    connect_close_request(&window, &ui);

    ui.sync_controls();

    if loaded_state.maximized {
        window.set_maximized(true);
    }
    window.present();

    if let Some(last_notebook) = loaded_state.last_notebook {
        ui.restore_last_notebook(&last_notebook);
    }
}

/// Registers standard application keyboard accelerators.
fn register_accels(app: &adw::Application) {
    app.set_accels_for_action("win.open-notebook", &["<Control>o"]);
    app.set_accels_for_action("win.new-note", &["<Control>n"]);
    app.set_accels_for_action("win.save-note", &["<Control>s"]);
    app.set_accels_for_action("win.go-back", &["<Alt>Left"]);
    app.set_accels_for_action("win.go-forward", &["<Alt>Right"]);
    app.set_accels_for_action("win.today-journal", &["<Control>j"]);
    app.set_accels_for_action("win.edit-page", &["<Control>e"]);
    app.set_accels_for_action("win.preferences", &["<Control>comma"]);
}

/// Loads persisted capability preferences and resolves the initial feature set.
fn load_capability_state() -> (PreferencesStore, RequestedPreferences, FeatureSet) {
    let store = PreferencesStore::from_env();
    let requested = store.load();
    let features = FeatureSet::from_requested(&requested);
    (store, requested, features)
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
        disabled_action("new-folder"),
        disabled_action("go-back"),
        disabled_action("go-forward"),
    )
}

/// Creates a window action that starts disabled until shell state enables it.
fn disabled_action(name: &str) -> gio::SimpleAction {
    let action = gio::SimpleAction::new(name, None);
    action.set_enabled(false);
    action
}

/// Builds the shared Rename/Move/Delete menu for the header bar or a context popover.
fn build_note_menu(action_prefix: &str) -> gio::Menu {
    let menu = gio::Menu::new();
    for (label, action) in NOTE_MENU_ITEMS {
        menu.append(Some(label), Some(&format!("{action_prefix}{action}")));
    }
    menu
}

fn build_sidebar_list() -> gtk::ListBox {
    let list = gtk::ListBox::new();
    list.set_selection_mode(gtk::SelectionMode::Single);
    list.set_activate_on_single_click(true);
    list.add_css_class("navigation-sidebar");
    list
}

fn build_main_menu_button() -> gtk::MenuButton {
    let menu = gio::Menu::new();
    let main_section = gio::Menu::new();
    main_section.append(Some("_Open Notebook…"), Some("win.open-notebook"));
    main_section.append(Some("_New Notebook…"), Some("win.new-notebook"));
    main_section.append(Some("_New Folder…"), Some("win.new-folder"));
    main_section.append(Some("_Today's Journal"), Some("win.today-journal"));
    main_section.append(Some("_Journal for Date…"), Some("win.journal-date"));
    let preferences_section = gio::Menu::new();
    preferences_section.append(Some("_Preferences"), Some("win.preferences"));
    let about_section = gio::Menu::new();
    about_section.append(Some("_About Cartapacio"), Some("win.about"));
    menu.append_section(None, &main_section);
    menu.append_section(None, &preferences_section);
    menu.append_section(None, &about_section);

    let button = gtk::MenuButton::builder()
        .icon_name("open-menu-symbolic")
        .menu_model(&menu)
        .primary(true)
        .tooltip_text("Main Menu")
        .build();
    set_accessible_label(&button, "Main Menu");
    button
}

fn build_sidebar_page(list: &gtk::ListBox, menu_button: &gtk::MenuButton) -> adw::NavigationPage {
    let scrolled = gtk::ScrolledWindow::new();
    scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    scrolled.set_vexpand(true);
    scrolled.set_child(Some(list));

    let header = adw::HeaderBar::new();
    header.pack_end(menu_button);

    let toolbar = adw::ToolbarView::new();
    toolbar.add_top_bar(&header);
    toolbar.set_content(Some(&scrolled));

    adw::NavigationPage::new(&toolbar, "Notebooks")
}

fn build_header_actions() -> HeaderActions {
    let edit_content = adw::ButtonContent::builder()
        .icon_name("document-edit-symbolic")
        .label("Edit")
        .build();
    let edit_button = gtk::Button::new();
    edit_button.set_child(Some(&edit_content));
    edit_button.set_action_name(Some("win.edit-page"));
    edit_button.set_tooltip_text(Some("Edit Markdown"));
    set_accessible_label(&edit_button, "Edit Page");
    edit_button.set_visible(false);

    let new_note_button = gtk::Button::from_icon_name("document-new-symbolic");
    new_note_button.set_action_name(Some("win.new-note"));
    new_note_button.set_tooltip_text(Some("New Note"));
    set_accessible_label(&new_note_button, "New Note");

    let note_menu = build_note_menu("win.");
    let note_menu_button = gtk::MenuButton::builder()
        .icon_name("open-menu-symbolic")
        .menu_model(&note_menu)
        .tooltip_text("Note Menu")
        .build();
    set_accessible_label(&note_menu_button, "Note Menu");
    note_menu_button.set_visible(false);

    let back_button = gtk::Button::from_icon_name("go-previous-symbolic");
    back_button.set_action_name(Some("win.go-back"));
    back_button.set_tooltip_text(Some("Back"));
    set_accessible_label(&back_button, "Back");
    back_button.set_visible(false);

    let forward_button = gtk::Button::from_icon_name("go-next-symbolic");
    forward_button.set_action_name(Some("win.go-forward"));
    forward_button.set_tooltip_text(Some("Forward"));
    set_accessible_label(&forward_button, "Forward");
    forward_button.set_visible(false);

    let tasks_toggle = gtk::ToggleButton::new();
    tasks_toggle.set_icon_name("checkbox-checked-symbolic");
    tasks_toggle.set_tooltip_text(Some("Tasks"));
    set_accessible_label(&tasks_toggle, "Tasks");

    HeaderActions {
        edit: edit_button,
        edit_content,
        new_note: new_note_button,
        note_menu: note_menu_button,
        back: back_button,
        forward: forward_button,
        tasks: tasks_toggle,
    }
}

fn build_content_stack() -> ContentWidgets {
    let stack = gtk::Stack::new();
    stack.set_hexpand(true);
    stack.set_vexpand(true);
    stack.add_named(&build_no_notebook_page(), Some("no-notebook"));
    stack.add_named(&build_empty_notebook_page(), Some("empty-notebook"));
    stack.add_named(&build_selection_page(), Some("selection"));

    let note_error_page = build_note_error_page();
    stack.add_named(&note_error_page, Some("note-error"));

    let editor_view = build_editor_view();
    let read_view = build_read_view();
    let page_extras_before = build_page_extras_box();
    let page_extras_after = build_page_extras_box();
    let editor_stack = build_editor_stack(
        &editor_view,
        &read_view,
        &page_extras_before,
        &page_extras_after,
    );
    let note_title_entry = build_note_title_entry();
    let read_title_label = build_read_title_label();
    let title_error_label = build_title_error_label();
    let save_banner = build_save_banner();
    let note_page = build_note_page(
        &save_banner,
        &note_title_entry,
        &read_title_label,
        &title_error_label,
        &editor_stack,
    );
    stack.add_named(&note_page, Some("note"));
    let tasks = build_tasks_page();
    stack.add_named(&tasks.stack, Some("tasks"));
    stack.set_visible_child_name("no-notebook");

    let window_title = adw::WindowTitle::new("Cartapacio", "");
    ContentWidgets {
        stack,
        window_title,
        note_error_page,
        editor_stack,
        editor_view,
        read_view,
        page_extras_before,
        page_extras_after,
        read_title_label,
        note_title_entry,
        title_error_label,
        save_banner,
        tasks_stack: tasks.stack,
        tasks_list_view: tasks.list_view,
    }
}

fn build_editor_view() -> gtk::TextView {
    let view = gtk::TextView::new();
    view.set_wrap_mode(gtk::WrapMode::WordChar);
    view.set_monospace(true);
    view.set_left_margin(12);
    view.set_right_margin(12);
    view.set_top_margin(12);
    view.set_bottom_margin(12);
    view.set_hexpand(true);
    view.set_vexpand(true);
    view
}

fn build_read_view() -> gtk::TextView {
    let view = gtk::TextView::new();
    view.set_wrap_mode(gtk::WrapMode::WordChar);
    view.set_editable(false);
    view.set_cursor_visible(true);
    view.set_left_margin(12);
    view.set_right_margin(12);
    view.set_top_margin(12);
    view.set_bottom_margin(12);
    view.set_hexpand(true);
    view.set_vexpand(true);
    view.set_can_focus(true);
    set_accessible_label(&view, "Page content");
    view
}

fn build_page_extras_box() -> gtk::Box {
    let container = gtk::Box::new(gtk::Orientation::Vertical, 6);
    container.set_margin_start(12);
    container.set_margin_end(12);
    container.set_margin_top(6);
    container.set_margin_bottom(6);
    container.set_visible(false);
    container
}

fn build_editor_stack(
    editor_view: &gtk::TextView,
    read_view: &gtk::TextView,
    page_extras_before: &gtk::Box,
    page_extras_after: &gtk::Box,
) -> gtk::Stack {
    let editor_scroll = gtk::ScrolledWindow::new();
    editor_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    editor_scroll.set_vexpand(true);
    editor_scroll.set_hexpand(true);
    editor_scroll.set_child(Some(editor_view));

    let read_page = gtk::Box::new(gtk::Orientation::Vertical, 0);
    read_page.set_hexpand(true);
    read_page.append(page_extras_before);
    read_page.append(read_view);
    read_page.append(page_extras_after);

    let read_scroll = gtk::ScrolledWindow::new();
    read_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    read_scroll.set_vexpand(true);
    read_scroll.set_hexpand(true);
    read_scroll.set_child(Some(&read_page));

    let stack = gtk::Stack::new();
    stack.set_vexpand(true);
    stack.set_hexpand(true);
    stack.add_named(&editor_scroll, Some("edit"));
    stack.add_named(&read_scroll, Some("read"));
    stack.set_visible_child_name("read");
    stack
}

fn build_note_title_entry() -> gtk::Entry {
    let entry = gtk::Entry::new();
    entry.set_hexpand(true);
    entry.set_placeholder_text(Some("Page Title"));
    entry.add_css_class("title-2");
    entry.set_margin_start(12);
    entry.set_margin_end(12);
    entry.set_margin_top(18);
    entry.set_margin_bottom(6);
    set_accessible_label(&entry, "Page title");
    entry
}

fn build_read_title_label() -> gtk::Label {
    let label = gtk::Label::builder()
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    label.add_css_class("title-2");
    label.set_margin_start(12);
    label.set_margin_end(12);
    label.set_margin_top(18);
    label.set_margin_bottom(6);
    label
}

fn build_title_error_label() -> gtk::Label {
    let label = gtk::Label::builder()
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .visible(false)
        .build();
    label.add_css_class("error");
    label.set_margin_start(12);
    label.set_margin_end(12);
    label.set_margin_bottom(6);
    label
}

fn build_save_banner() -> adw::Banner {
    let banner = adw::Banner::new("Changes couldn't be saved");
    banner.set_button_label(Some("Retry"));
    banner.set_revealed(false);
    banner
}

fn build_note_page(
    save_banner: &adw::Banner,
    title_entry: &gtk::Entry,
    read_title_label: &gtk::Label,
    title_error_label: &gtk::Label,
    editor_stack: &gtk::Stack,
) -> gtk::Box {
    let container = gtk::Box::new(gtk::Orientation::Vertical, 0);
    container.set_hexpand(true);
    container.set_vexpand(true);
    container.append(save_banner);
    container.append(read_title_label);
    container.append(title_entry);
    container.append(title_error_label);
    container.append(editor_stack);
    container
}

fn build_note_error_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_icon_name(Some("dialog-error-symbolic"));
    page.set_title("Couldn't open note");
    page
}

fn build_content_page(
    stack: &gtk::Stack,
    window_title: &adw::WindowTitle,
    actions: &HeaderActions,
) -> adw::NavigationPage {
    let open_button = gtk::Button::from_icon_name("document-open-symbolic");
    open_button.set_tooltip_text(Some("Open Notebook…"));
    open_button.set_action_name(Some("win.open-notebook"));
    set_accessible_label(&open_button, "Open Notebook…");

    let header = adw::HeaderBar::new();
    header.pack_start(&actions.back);
    header.pack_start(&actions.forward);
    header.pack_start(&open_button);
    header.pack_start(&actions.new_note);
    header.pack_end(&actions.note_menu);
    header.pack_end(&actions.tasks);
    header.pack_end(&actions.edit);
    header.set_title_widget(Some(window_title));

    let clamp = adw::Clamp::new();
    clamp.set_maximum_size(CONTENT_MAX_WIDTH);
    clamp.set_tightening_threshold(480);
    clamp.set_child(Some(stack));

    let toolbar = adw::ToolbarView::new();
    toolbar.add_top_bar(&header);
    toolbar.set_content(Some(&clamp));

    adw::NavigationPage::new(&toolbar, "Cartapacio")
}

fn build_no_notebook_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_title("No Notebook Open");
    page.set_description(Some(
        "Open an existing notebook folder or create a new one to start writing notes",
    ));

    if let Some(texture) = load_illustration() {
        page.set_paintable(Some(&texture));
    } else {
        page.set_icon_name(Some("folder-symbolic"));
    }

    let open_button = action_button("Open Notebook…", "win.open-notebook", true);
    let new_button = action_button("New Notebook…", "win.new-notebook", false);

    let actions = gtk::Box::new(gtk::Orientation::Horizontal, 12);
    actions.set_halign(gtk::Align::Center);
    actions.set_margin_top(12);
    actions.append(&open_button);
    actions.append(&new_button);
    page.set_child(Some(&actions));
    page
}

fn build_empty_notebook_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_icon_name(Some("folder-symbolic"));
    page.set_title("No Pages");
    page.set_description(Some(
        "Add Markdown files or folders to this folder to create pages",
    ));
    page
}

fn build_selection_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_icon_name(Some("text-x-generic-symbolic"));
    page.set_title("Select a Page");
    page.set_description(Some("Choose a page from the sidebar"));
    page
}

fn load_illustration() -> Option<gtk::gdk::Texture> {
    let bytes = glib::Bytes::from_static(ILLUSTRATION_BYTES);
    gtk::gdk::Texture::from_bytes(&bytes).ok()
}

/// Registers a parameterless window action that calls `callback` with shared UI state.
fn add_action<F>(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>, name: &str, callback: F)
where
    F: Fn(&Rc<ShellUi>) + 'static,
{
    let action = gio::SimpleAction::new(name, None);
    let ui = Rc::clone(ui);
    action.connect_activate(move |_, _| callback(&ui));
    window.add_action(&action);
}

/// Registers a window action that runs `action` on the open page base path, if any.
fn add_open_page_action(
    window: &adw::ApplicationWindow,
    ui: &Rc<ShellUi>,
    name: &str,
    action: fn(&Rc<ShellUi>, &Path),
) {
    add_action(window, ui, name, move |ui| {
        if let Some(page_base) = ui.selected_page_base() {
            action(ui, &page_base);
        }
    });
}

/// Connects the header, menu, journal, and note-management window actions.
fn connect_actions(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>) {
    add_action(window, ui, "open-notebook", |ui| {
        ui.request_prompt_folder(FolderPurpose::Open);
    });
    add_action(window, ui, "new-notebook", |ui| {
        ui.request_prompt_folder(FolderPurpose::New);
    });
    add_action(window, ui, "about", |ui| ui.show_about());
    add_action(window, ui, "preferences", ShellUi::show_preferences);
    add_open_page_action(window, ui, "move-note", ShellUi::request_move_page);
    add_open_page_action(window, ui, "delete-note", ShellUi::request_delete_page);
    add_action(window, ui, "properties", ShellUi::request_properties);
    add_action(window, ui, "save-note", |ui| {
        let _ = ui.flush_pending_changes();
    });

    let ui_retry = Rc::clone(ui);
    ui.save_banner.connect_button_clicked(move |_| {
        let _ = ui_retry.flush_pending_changes();
    });
    add_action(window, ui, "today-journal", |ui| {
        ui.request_today_journal();
    });
    add_action(window, ui, "journal-date", |ui| {
        ui.request_journal_date();
    });

    let ui_new_note = Rc::clone(ui);
    ui.new_note_action
        .connect_activate(move |_, _| ui_new_note.request_new_note());
    window.add_action(&ui.new_note_action);

    let ui_new_folder = Rc::clone(ui);
    ui.new_folder_action
        .connect_activate(move |_, _| ui_new_folder.request_new_folder());
    window.add_action(&ui.new_folder_action);

    let ui_toggle = Rc::clone(ui);
    ui.edit_action
        .connect_activate(move |_, _| ui_toggle.toggle_edit());
    window.add_action(&ui.edit_action);

    let ui_back = Rc::clone(ui);
    ui.back_action
        .connect_activate(move |_, _| ui_back.request_history(HistoryDirection::Back));
    window.add_action(&ui.back_action);

    let ui_forward = Rc::clone(ui);
    ui.forward_action
        .connect_activate(move |_, _| ui_forward.request_history(HistoryDirection::Forward));
    window.add_action(&ui.forward_action);
}

/// Connects editor change tracking, sidebar activation/selection, and submodule controllers.
///
/// Row indexes are resolved against the current `sidebar_entries` snapshot at
/// event time rather than captured paths, so rebuilt sidebars never leave
/// callbacks pointing at stale entries.
fn connect_editor_and_sidebar(ui: &Rc<ShellUi>) {
    let ui_changed = Rc::clone(ui);
    ui.editor_view
        .buffer()
        .connect_changed(move |_| ui_changed.on_editor_changed());
    connect_title_entry(ui);

    let ui_activate = Rc::clone(ui);
    ui.sidebar_list.connect_row_activated(move |_, row| {
        let index = usize::try_from(row.index()).ok();
        let page_base = index.and_then(|index| {
            ui_activate
                .state
                .borrow()
                .sidebar_entries
                .get(index)
                .map(|entry| entry.base_path.clone())
        });
        if let Some(page_base) = page_base
            && let Some(root) = ui_activate.notebook_root()
        {
            ui_activate.request_open_note(&root.join(page_content_path(&page_base)));
        }
    });

    connect_sidebar_context_menu(ui);
    connect_read_view_links(ui);
    connect_tasks_ui(ui);
}

/// Connects inline title commit, focus-loss commit, Escape restore, and error clearing.
fn connect_title_entry(ui: &Rc<ShellUi>) {
    let ui_activate = Rc::clone(ui);
    ui.note_title_entry.connect_activate(move |_| {
        if ui_activate.state.borrow().transient.title.updating
            || ui_activate.state.borrow().transient.title.committing
        {
            return;
        }
        let _ = ui_activate.commit_title();
    });

    let ui_changed = Rc::clone(ui);
    ui.note_title_entry.connect_changed(move |_| {
        if !ui_changed.state.borrow().transient.title.updating {
            ui_changed.title_error_label.set_visible(false);
        }
    });

    let focus = gtk::EventControllerFocus::new();
    let ui_focus = Rc::clone(ui);
    focus.connect_leave(move |_| {
        if ui_focus.state.borrow().transient.title.updating
            || ui_focus.state.borrow().transient.title.committing
        {
            return;
        }
        let _ = ui_focus.commit_title();
    });
    ui.note_title_entry.add_controller(focus);

    let keys = gtk::EventControllerKey::new();
    keys.set_propagation_phase(gtk::PropagationPhase::Capture);
    let ui_keys = Rc::clone(ui);
    keys.connect_key_pressed(move |_, key, _, _| {
        if key == gtk::gdk::Key::Escape {
            ui_keys.revert_title_entry();
            glib::Propagation::Stop
        } else {
            glib::Propagation::Proceed
        }
    });
    ui.note_title_entry.add_controller(keys);
}

/// Installs secondary-click and Menu / Shift+F10 keyboard controllers for sidebar context menus.
///
/// The controllers only locate the target row; opening a popover keeps the
/// open note and sidebar selection unchanged.
fn connect_sidebar_context_menu(ui: &Rc<ShellUi>) {
    let click = gtk::GestureClick::new();
    click.set_button(3);
    let ui_click = Rc::downgrade(ui);
    click.connect_pressed(move |_, _, _, y| {
        let Some(ui) = ui_click.upgrade() else {
            return;
        };
        let Some(y) = coordinate_to_i32(y) else {
            return;
        };
        let Some(row) = ui.sidebar_list.row_at_y(y) else {
            return;
        };
        let _ = open_sidebar_context_menu(&ui, &row);
    });
    ui.sidebar_list.add_controller(click);

    let keys = gtk::EventControllerKey::new();
    let ui_keys = Rc::downgrade(ui);
    keys.connect_key_pressed(move |_, key, _, state| {
        if !is_context_menu_key(key, state) {
            return glib::Propagation::Proceed;
        }
        let Some(ui) = ui_keys.upgrade() else {
            return glib::Propagation::Proceed;
        };
        let Some(row) = ui.sidebar_list.selected_row() else {
            return glib::Propagation::Proceed;
        };
        if open_sidebar_context_menu(&ui, &row) {
            glib::Propagation::Stop
        } else {
            glib::Propagation::Proceed
        }
    });
    ui.sidebar_list.add_controller(keys);
}

/// Opens the unified page context menu for a sidebar row.
///
/// Returns `false` when the row index does not map to a current sidebar entry.
fn open_sidebar_context_menu(ui: &Rc<ShellUi>, row: &gtk::ListBoxRow) -> bool {
    let Some(index) = usize::try_from(row.index()).ok() else {
        return false;
    };
    let page_base = {
        let state = ui.state.borrow();
        page_base_at(&state.sidebar_entries, index)
    };
    page_base.is_some_and(|page_base| {
        ui.show_page_context_menu(row, &page_base);
        true
    })
}

/// Converts a pointer coordinate to a rounded GTK integer, rejecting non-finite values.
fn coordinate_to_i32(value: f64) -> Option<i32> {
    value.round().to_string().parse().ok()
}

/// Matches the standard context-menu keys: Menu, `ContextMenu`, and Shift+F10.
fn is_context_menu_key(key: gtk::gdk::Key, state: gtk::gdk::ModifierType) -> bool {
    matches!(key, gtk::gdk::Key::Menu | gtk::gdk::Key::ContextMenu)
        || (key == gtk::gdk::Key::F10 && state.contains(gtk::gdk::ModifierType::SHIFT_MASK))
}

/// Flushes pending edits on close and keeps the window open if saving fails.
fn connect_close_request(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>) {
    let ui_close = Rc::clone(ui);
    window.connect_close_request(move |_| {
        if ui_close.flush_pending_changes() {
            ui_close.save_state();
            glib::Propagation::Proceed
        } else {
            glib::Propagation::Stop
        }
    });
}

/// Re-renders an active Read page when system theme, contrast, or scale changes.
fn connect_presentation_changes(ui: &Rc<ShellUi>) {
    let style_manager = adw::StyleManager::default();
    let ui_dark = Rc::downgrade(ui);
    style_manager.connect_dark_notify(move |_| {
        if let Some(ui) = ui_dark.upgrade() {
            ui.rerender_read_if_active();
        }
    });
    let ui_contrast = Rc::downgrade(ui);
    style_manager.connect_high_contrast_notify(move |_| {
        if let Some(ui) = ui_contrast.upgrade() {
            ui.rerender_read_if_active();
        }
    });
    let ui_scale = Rc::downgrade(ui);
    ui.read_view.connect_scale_factor_notify(move |_| {
        if let Some(ui) = ui_scale.upgrade() {
            ui.rerender_read_if_active();
        }
    });
}

/// Connects Read view tooltips, pointer cursor feedback, click activation, and keyboard link opening.
///
/// Return and keypad Enter open the link at the text cursor so link navigation stays
/// keyboard-accessible, while hover changes the cursor and shows the
/// destination in a tooltip.
fn connect_read_view_links(ui: &Rc<ShellUi>) {
    ui.read_view.set_has_tooltip(true);
    let view_tooltip = ui.read_view.clone();
    ui.read_view
        .connect_query_tooltip(move |_, x, y, _, tooltip| {
            link_destination_at_position(&view_tooltip, f64::from(x), f64::from(y)).is_some_and(
                |destination| {
                    tooltip.set_text(Some(&destination));
                    true
                },
            )
        });

    let motion = gtk::EventControllerMotion::new();
    let view_motion = ui.read_view.clone();
    motion.connect_motion(move |_, x, y| {
        let cursor = link_destination_at_position(&view_motion, x, y).map(|_| "pointer");
        view_motion.set_cursor_from_name(cursor);
    });
    let view_leave = ui.read_view.clone();
    motion.connect_leave(move |_| {
        view_leave.set_cursor_from_name(None);
    });
    ui.read_view.add_controller(motion);

    let click = gtk::GestureClick::new();
    click.set_button(1);
    let ui_click = Rc::clone(ui);
    let view_click = ui.read_view.clone();
    click.connect_released(move |_, n_press, x, y| {
        if n_press == 1
            && let Some(destination) = link_destination_at_position(&view_click, x, y)
        {
            ui_click.activate_link(&destination);
        }
    });
    ui.read_view.add_controller(click);

    let keys = gtk::EventControllerKey::new();
    let ui_keys = Rc::clone(ui);
    keys.connect_key_pressed(move |_, key, _, _| {
        if matches!(key, gtk::gdk::Key::Return | gtk::gdk::Key::KP_Enter) {
            let buffer = ui_keys.read_view.buffer();
            let iter = buffer.iter_at_mark(&buffer.get_insert());
            if let Some(destination) = link_destination_at_iter(&iter) {
                ui_keys.activate_link(&destination);
                return glib::Propagation::Stop;
            }
        }
        glib::Propagation::Proceed
    });
    ui.read_view.add_controller(keys);
}

impl ShellUi {
    /// Requests opening or creating a notebook after flushing pending edits.
    fn request_prompt_folder(self: &Rc<Self>, purpose: FolderPurpose) {
        if self.flush_pending_changes() {
            self.prompt_folder(purpose);
        }
    }

    fn prompt_folder(self: &Rc<Self>, purpose: FolderPurpose) {
        let dialog = gtk::FileDialog::builder()
            .title(purpose.dialog_title())
            .accept_label(purpose.accept_label())
            .modal(true)
            .build();

        let ui = Rc::clone(self);
        let parent = ui.window.clone();
        dialog.select_folder(
            Some(&parent),
            None::<&gio::Cancellable>,
            move |result| match result {
                Ok(file) => {
                    if let Some(path) = file.path() {
                        ui.open_selected_folder(&path, purpose);
                    } else {
                        ui.show_toast("Couldn't open notebook");
                    }
                }
                Err(error) => {
                    if !error.matches(gtk::DialogError::Dismissed) {
                        ui.show_toast("Couldn't open notebook");
                    }
                }
            },
        );
    }

    /// Validates a chosen folder and applies it as the active notebook.
    ///
    /// A folder chosen for a new notebook is rejected if it already contains
    /// pages; opening an existing notebook accepts any scanned tree.
    fn open_selected_folder(&self, path: &Path, purpose: FolderPurpose) {
        match scan_notebook(path) {
            Ok(notebook) => {
                if purpose == FolderPurpose::New && notebook.has_pages() {
                    self.show_toast("Folder already contains pages");
                    return;
                }
                self.apply_notebook(notebook);
            }
            Err(_) => self.show_toast("Couldn't open notebook"),
        }
    }

    fn restore_last_notebook(&self, path: &Path) {
        match scan_notebook(path) {
            Ok(notebook) => self.apply_notebook(notebook),
            Err(_) => self.show_toast("Couldn't reopen notebook"),
        }
    }

    /// Installs a scanned notebook, resetting editor, history, task, and page state.
    fn apply_notebook(&self, notebook: Notebook) {
        let subtitle = notebook
            .root
            .file_name()
            .map_or_else(String::new, |name| name.to_string_lossy().into_owned());
        self.window_title.set_subtitle(&subtitle);
        {
            let mut state = self.state.borrow_mut();
            state.notebook = Some(notebook);
            cancel_autosave_source(&mut state);
            state.selected_note = None;
            state.note = None;
            state.draft = false;
            state.view_mode = ViewMode::Read;
            state.save_error = None;
            state.history = NavigationHistory::default();
            state.showing_tasks = false;
            state.transient.updating_tasks_toggle = false;
            state.pending_tasks.clear();
        }
        self.clear_editor();
        self.clear_title_widgets();
        self.hide_save_banner();
        self.apply_view_mode_widgets(ViewMode::Read);
        let has_pages = self
            .state
            .borrow()
            .notebook
            .as_ref()
            .is_some_and(Notebook::has_pages);
        let page = if has_pages {
            "selection"
        } else {
            "empty-notebook"
        };
        self.content_stack.set_visible_child_name(page);
        self.refresh_sidebar();
        self.sync_controls();
        self.save_state();
    }

    fn clear_editor(&self) {
        self.set_editor_text("");
        self.read_view.buffer().set_text("");
        extras::clear_box(&self.page_extras_before);
        extras::clear_box(&self.page_extras_after);
        self.state.borrow_mut().preview_headings.clear();
    }

    /// Requests opening a note after flushing pending edits.
    ///
    /// Re-selecting the already open note is a no-op.
    fn request_open_note(self: &Rc<Self>, path: &Path) {
        {
            let state = self.state.borrow();
            if state.selected_note.as_deref() == Some(path) && state.note.is_some() {
                return;
            }
        }
        if self.flush_pending_changes() {
            self.open_note(path);
        }
    }

    /// Resolves and opens a Read view link from the active note.
    ///
    /// Internal links flush pending edits through normal page navigation,
    /// external URIs launch with the system handler, and unsupported or
    /// invalid links produce user-facing toast feedback.
    fn activate_link(self: &Rc<Self>, destination: &str) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let Some(current) = self.state.borrow().selected_note.clone() else {
            return;
        };
        let Ok(current_rel) = current.strip_prefix(&root) else {
            return;
        };
        match resolve_link(&root, current_rel, destination) {
            Ok(LinkTarget::Internal { relative_path }) => {
                self.request_open_note(&root.join(relative_path));
            }
            Ok(LinkTarget::External(uri)) => {
                let launcher = gtk::UriLauncher::new(&uri);
                let ui = Rc::clone(self);
                let parent = ui.window.clone();
                launcher.launch(Some(&parent), None::<&gio::Cancellable>, move |result| {
                    if result.is_err() {
                        ui.show_toast("Couldn't open link");
                    }
                });
            }
            Ok(LinkTarget::Unsupported) => self.show_toast("Unsupported link"),
            Err(LinkError::Missing) => self.show_toast("Link target not found"),
            Err(LinkError::EscapesNotebook) => {
                self.show_toast("Link points outside notebook");
            }
        }
    }

    fn history_available(&self, direction: HistoryDirection) -> bool {
        let state = self.state.borrow();
        match direction {
            HistoryDirection::Back => state.history.can_go_back(),
            HistoryDirection::Forward => state.history.can_go_forward(),
        }
    }

    fn history_target(&self, direction: HistoryDirection) -> Option<PathBuf> {
        let state = self.state.borrow();
        match direction {
            HistoryDirection::Back => state.history.peek_back(),
            HistoryDirection::Forward => state.history.peek_forward(),
        }
        .map(Path::to_path_buf)
    }

    /// Requests back or forward navigation after flushing pending edits.
    fn request_history(self: &Rc<Self>, direction: HistoryDirection) {
        if !self.history_available(direction) {
            return;
        }
        if self.flush_pending_changes() {
            self.perform_history(direction);
        }
    }

    /// Checks whether a logical content path names an existing content file or implicit page folder.
    fn page_target_exists(&self, logical_path: &Path) -> bool {
        if is_regular_file(logical_path) {
            return true;
        }
        let Some(root) = self.notebook_root() else {
            return false;
        };
        let Ok(relative) = logical_path.strip_prefix(&root) else {
            return false;
        };
        let Some(base) = page_base_from_content(relative) else {
            return false;
        };
        is_real_directory(&root.join(base))
    }

    /// Moves history and opens the target page without recording a new history entry.
    ///
    /// The target is verified before moving the history cursor so a deleted
    /// page does not strand navigation on a missing path.
    fn perform_history(&self, direction: HistoryDirection) {
        let Some(target) = self.history_target(direction) else {
            return;
        };
        if !self.page_target_exists(&target) {
            let message = match direction {
                HistoryDirection::Back => "Couldn't open previous note",
                HistoryDirection::Forward => "Couldn't open next note",
            };
            self.show_toast(message);
            return;
        }
        {
            let mut state = self.state.borrow_mut();
            match direction {
                HistoryDirection::Back => {
                    let _ = state.history.back();
                }
                HistoryDirection::Forward => {
                    let _ = state.history.forward();
                }
            }
        }
        self.open_note_inner(&target, false, None);
    }

    fn open_note(&self, path: &Path) {
        self.open_note_inner(path, true, None);
    }

    /// Loads a page file or implicit page draft into the editor, then refreshes sidebar and controls.
    ///
    /// `record_history` is false only when traversal itself already moved the
    /// history cursor (back/forward), preventing duplicate entries.
    /// `initial_mode` overrides the default of Read for existing pages and
    /// Edit for implicit drafts when a creation flow or in-place move requires it.
    fn open_note_inner(&self, path: &Path, record_history: bool, initial_mode: Option<ViewMode>) {
        self.cancel_autosave_timer();
        self.title_error_label.set_visible(false);
        let content_exists = is_regular_file(path);
        let base = page_base_from_content(path);
        let implicit_exists = base.as_deref().is_some_and(is_real_directory);
        if content_exists {
            match load_note(path) {
                Ok(note) => {
                    self.set_editor_text(&note.body);
                    self.read_view.buffer().set_text("");
                    let display = page_display_title(&note.title, base.as_deref().unwrap_or(path));
                    self.set_title_widget(&note.title, base.as_deref());
                    self.window_title.set_subtitle(&display);
                    self.hide_save_banner();
                    self.set_note_state(path, Some(note), false);
                    self.content_stack.set_visible_child_name("note");
                    self.enter_view_mode(initial_mode.unwrap_or(ViewMode::Read));
                    if record_history {
                        self.state.borrow_mut().history.push(path.to_path_buf());
                    }
                }
                Err(error) => {
                    self.set_editor_text("");
                    self.read_view.buffer().set_text("");
                    self.set_note_state(path, None, false);
                    self.apply_view_mode_widgets(ViewMode::Read);
                    self.clear_title_widgets();
                    self.hide_save_banner();
                    let display = self.display_note_path(path);
                    self.note_error_page.set_description(Some(&format!(
                        "{display} could not be opened: {error}. Fix the file and try again"
                    )));
                    self.window_title.set_subtitle(&display);
                    self.content_stack.set_visible_child_name("note-error");
                }
            }
        } else if implicit_exists {
            let title = base.as_deref().map_or_else(
                || "Untitled".to_owned(),
                |base| page_display_title("", base),
            );
            let draft = Note::draft(&title, "", Local::now().fixed_offset());
            self.set_editor_text("");
            self.read_view.buffer().set_text("");
            self.set_title_widget(&title, base.as_deref());
            self.window_title.set_subtitle(&title);
            self.hide_save_banner();
            self.set_note_state(path, Some(draft), true);
            self.content_stack.set_visible_child_name("note");
            self.enter_view_mode(initial_mode.unwrap_or(ViewMode::Edit));
            if record_history {
                self.state.borrow_mut().history.push(path.to_path_buf());
            }
        } else {
            self.show_toast("Couldn't open note");
            return;
        }
        self.refresh_sidebar();
        self.sync_controls();
    }

    /// Replaces editor text while suppressing the dirty-state callback.
    fn set_editor_text(&self, text: &str) {
        self.state.borrow_mut().transient.loading_note = true;
        self.editor_view.buffer().set_text(text);
        self.state.borrow_mut().transient.loading_note = false;
    }

    /// Replaces the inline title field text without treating it as a user edit.
    fn set_title_entry_text(&self, text: &str) {
        self.state.borrow_mut().transient.title.updating = true;
        self.note_title_entry.set_text(text);
        self.state.borrow_mut().transient.title.updating = false;
    }

    /// Sets the inline title text, placeholder, Read heading, and clears any previous inline error.
    fn set_title_widget(&self, title: &str, base: Option<&Path>) {
        let placeholder = self.title_placeholder(base);
        self.state.borrow_mut().transient.title.updating = true;
        self.note_title_entry.set_text(title);
        self.note_title_entry
            .set_placeholder_text(Some(&placeholder));
        self.state.borrow_mut().transient.title.updating = false;
        let heading = resolved_display_title(title, base, &placeholder);
        self.read_title_label.set_label(&heading);
        self.title_error_label.set_visible(false);
    }

    /// Clears the inline title field, Read heading, and restores the generic placeholder.
    fn clear_title_widgets(&self) {
        self.state.borrow_mut().transient.title.updating = true;
        self.note_title_entry.set_text("");
        self.note_title_entry
            .set_placeholder_text(Some("Page Title"));
        self.state.borrow_mut().transient.title.updating = false;
        self.read_title_label.set_label("");
        self.title_error_label.set_visible(false);
    }

    /// Computes the placeholder title for the current or prospective page base.
    fn title_placeholder(&self, base: Option<&Path>) -> String {
        let Some(base) = base else {
            return "Page Title".to_owned();
        };
        let is_unnamed_base = base
            .file_name()
            .is_some_and(|name| unnamed_page_number(&name.to_string_lossy()).is_some());
        if is_unnamed_base {
            return page_display_title("", base);
        }
        if let Some(root) = self.notebook_root() {
            let parent = base.parent().unwrap_or_else(|| Path::new(""));
            if let Ok(next) = next_unnamed_base(&root, parent, Some(base)) {
                return page_display_title("", &next);
            }
        }
        page_display_title("", base)
    }

    fn set_note_state(&self, path: &Path, note: Option<Note>, draft: bool) {
        let mut state = self.state.borrow_mut();
        cancel_autosave_source(&mut state);
        state.transient.loading_note = false;
        state.selected_note = Some(path.to_path_buf());
        state.note = note;
        state.draft = draft;
        state.view_mode = ViewMode::Read;
        state.showing_tasks = false;
    }

    fn display_note_path(&self, path: &Path) -> String {
        let root = self
            .state
            .borrow()
            .notebook
            .as_ref()
            .map(|notebook| notebook.root.clone());
        root.and_then(|root| path.strip_prefix(root).ok().map(Path::to_path_buf))
            .unwrap_or_else(|| path.to_path_buf())
            .display()
            .to_string()
    }

    /// Updates autosave scheduling when the editor body changes.
    ///
    /// Programmatic loads and error pages are ignored; reverting the body to
    /// its saved baseline cancels any pending debounce timer.
    fn on_editor_changed(self: &Rc<Self>) {
        if self.state.borrow().transient.loading_note || self.state.borrow().selected_note.is_none()
        {
            return;
        }
        if self.has_pending_body() {
            self.schedule_autosave();
        } else {
            self.cancel_autosave_timer();
        }
    }

    /// Reads the current Markdown editor buffer.
    fn current_body(&self) -> String {
        let buffer = self.editor_view.buffer();
        buffer
            .text(&buffer.start_iter(), &buffer.end_iter(), true)
            .to_string()
    }

    /// Reports whether the editor body differs from the saved baseline.
    fn has_pending_body(&self) -> bool {
        let body = self.current_body();
        let state = self.state.borrow();
        state
            .note
            .as_ref()
            .is_some_and(|note| buffer_is_modified(&body, &note.body))
    }

    /// Returns the trimmed title text when it differs from the saved title.
    fn pending_title(&self) -> Option<String> {
        let trimmed = self.note_title_entry.text().trim().to_string();
        let state = self.state.borrow();
        let note = state.note.as_ref()?;
        (trimmed != note.title).then_some(trimmed)
    }

    /// Schedules one debounced body autosave, replacing any earlier timer.
    fn schedule_autosave(self: &Rc<Self>) {
        self.cancel_autosave_timer();
        let ui = Rc::downgrade(self);
        let source = glib::timeout_add_local_once(AUTOSAVE_DELAY, move || {
            let Some(ui) = ui.upgrade() else {
                return;
            };
            ui.state.borrow_mut().autosave_source = None;
            if ui.has_pending_body() {
                let _ = ui.perform_save();
            }
        });
        self.state.borrow_mut().autosave_source = Some(source);
    }

    /// Cancels and clears any pending body autosave timer.
    fn cancel_autosave_timer(&self) {
        let mut state = self.state.borrow_mut();
        cancel_autosave_source(&mut state);
    }

    /// Restores the inline title field to the saved page title and clears errors.
    fn revert_title_entry(&self) {
        let title = self
            .state
            .borrow()
            .note
            .as_ref()
            .map_or_else(String::new, |note| note.title.clone());
        let base = self.selected_page_base();
        self.set_title_widget(&title, base.as_deref());
    }

    /// Commits an inline title edit through rename while flushing pending body edits first.
    fn commit_title(&self) -> bool {
        let Some(note) = self.state.borrow().note.clone() else {
            return true;
        };
        if self.state.borrow().transient.title.updating
            || self.state.borrow().transient.title.committing
        {
            return true;
        }
        let raw = self.note_title_entry.text().to_string();
        let trimmed = raw.trim().to_string();
        if trimmed == note.title {
            if raw != trimmed {
                self.set_title_entry_text(&trimmed);
            }
            self.title_error_label.set_visible(false);
            return true;
        }
        self.state.borrow_mut().transient.title.committing = true;
        let result = (|| -> bool {
            if !self.save_body_if_pending() {
                return false;
            }
            let Some(root) = self.notebook_root() else {
                return false;
            };
            let Some(selected) = self.state.borrow().selected_note.clone() else {
                return false;
            };
            let Ok(relative) = selected.strip_prefix(&root) else {
                return false;
            };
            let Some(base) = page_base_from_content(relative) else {
                return false;
            };
            let now = Local::now().fixed_offset();
            match rename_page(&root, &base, &trimmed, now) {
                Ok(change) => {
                    self.title_error_label.set_visible(false);
                    self.finish_inline_page_change(&change);
                    for error in &change.rewrite_errors {
                        self.show_toast(&format!(
                            "Couldn't update links in {}",
                            error.note_path.display()
                        ));
                    }
                    true
                }
                Err(error) => {
                    self.title_error_label
                        .set_label(&manage::inline_message(&error));
                    self.title_error_label.set_visible(true);
                    let entry = self.note_title_entry.clone();
                    let _ = glib::idle_add_local_once(move || {
                        let _ = entry.grab_focus();
                    });
                    false
                }
            }
        })();
        self.state.borrow_mut().transient.title.committing = false;
        result
    }

    /// Updates open-page paths, history, sidebar, and title widgets after an inline rename.
    fn finish_inline_page_change(&self, change: &PageChange) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let selected = self.state.borrow().selected_note.clone();
        let mapped = selected.as_deref().and_then(|path| {
            let relative = path.strip_prefix(&root).ok()?;
            remap_content_path(relative, &change.old_base, &change.new_base)
        });
        {
            let mut state = self.state.borrow_mut();
            state
                .history
                .remap_for_page_move_under_root(&root, &change.old_base, &change.new_base);
        }
        if !self.reload_notebook_from_disk() {
            return;
        }
        if let Some(mapped) = mapped {
            let new_path = root.join(&mapped);
            let base = page_base_from_content(&mapped);
            let loaded = if is_regular_file(&new_path) {
                load_note(&new_path).ok().map(|note| (note, false))
            } else {
                base.as_deref().map(|base| {
                    let title = page_display_title("", base);
                    (Note::draft(&title, "", Local::now().fixed_offset()), true)
                })
            };
            if let Some((note, draft)) = loaded {
                let display = page_display_title(&note.title, base.as_deref().unwrap_or(&mapped));
                self.set_title_widget(&note.title, base.as_deref());
                self.window_title.set_subtitle(&display);
                let mut state = self.state.borrow_mut();
                state.selected_note = Some(new_path);
                state.note = Some(note);
                state.draft = draft;
                state.transient.loading_note = false;
                state.showing_tasks = false;
            }
        }
        self.refresh_sidebar();
        self.refresh_empty_state();
        self.sync_controls();
    }

    /// Saves the body only when it differs from the saved baseline.
    fn save_body_if_pending(&self) -> bool {
        if self.has_pending_body() {
            self.perform_save()
        } else {
            true
        }
    }

    /// Flushes pending title and body edits, returning false on save failure.
    fn flush_pending_changes(&self) -> bool {
        self.cancel_autosave_timer();
        if self.pending_title().is_some() && !self.commit_title() {
            return false;
        }
        if self.has_pending_body() && !self.perform_save() {
            return false;
        }
        self.hide_save_banner();
        true
    }

    /// Applies mode-specific page stack and title visibility without rendering or syncing controls.
    fn apply_view_mode_widgets(&self, mode: ViewMode) {
        self.editor_stack.set_visible_child_name(mode.stack_child());
        let editing = mode == ViewMode::Edit;
        self.note_title_entry.set_visible(editing);
        self.read_title_label.set_visible(!editing);
        if !editing {
            self.title_error_label.set_visible(false);
        }
    }

    /// Renders the current editor buffer, capabilities, and page extras into Read view.
    fn render_read_view(&self) {
        let text = self.current_body();
        let features = self.state.borrow().features.clone();
        let context = read_preview_context(&self.read_view);
        let document = parse_markdown_with(&text, &features);
        let preview = render_document_with_context(&document, &features, &context);
        let headings = apply_preview(&self.read_view, &preview);
        let page_extras = {
            let state = self.state.borrow();
            let root = state
                .notebook
                .as_ref()
                .map(|notebook| notebook.root.as_path());
            let relative_path = state
                .selected_note
                .as_deref()
                .and_then(|path| root.and_then(|root| path.strip_prefix(root).ok()));
            let page_context = PageContext {
                document: &document,
                relative_path,
                note: state.note.as_ref(),
                notebook_root: root,
                notebook: state.notebook.as_ref(),
            };
            features.page_extras(&page_context)
        };
        self.state.borrow_mut().preview_headings = headings;
        let heading = self.read_display_title();
        self.read_title_label.set_label(&heading);

        let weak = self.self_weak.clone();
        let on_action: Rc<dyn Fn(PageExtraAction)> = Rc::new(move |action| {
            if let Some(ui) = weak.upgrade() {
                ui.activate_page_extra_action(&action);
            }
        });
        extras::render_page_extras(
            &page_extras,
            &self.page_extras_before,
            &self.page_extras_after,
            &on_action,
        );
    }

    /// Reports whether a page is currently displayed in Read mode.
    pub(super) fn is_read_page_active(&self) -> bool {
        let state = self.state.borrow();
        state.view_mode == ViewMode::Read
            && !state.showing_tasks
            && state.selected_note.is_some()
            && state.note.is_some()
            && self.content_stack.visible_child_name().as_deref() == Some("note")
    }

    /// Re-renders the open page in Read view when a Read page is active.
    pub(super) fn rerender_read_if_active(&self) {
        if self.is_read_page_active() {
            self.render_read_view();
        }
    }

    /// Activates a page-extra entry action through existing Read/navigation flows.
    fn activate_page_extra_action(&self, action: &PageExtraAction) {
        match action {
            PageExtraAction::HeadingAnchor { ordinal } => self.scroll_to_heading(*ordinal),
            PageExtraAction::OpenPage { relative_path } => {
                if let Some(root) = self.notebook_root()
                    && let Some(ui) = self.self_weak.upgrade()
                {
                    ui.request_open_note(&root.join(relative_path));
                }
            }
            PageExtraAction::None => {}
        }
    }

    /// Scrolls the Read view to a heading ordinal, places the cursor, and focuses it.
    fn scroll_to_heading(&self, ordinal: usize) {
        let offset = self
            .state
            .borrow()
            .preview_headings
            .iter()
            .find(|heading| heading.ordinal == ordinal)
            .and_then(|heading| i32::try_from(heading.char_offset).ok());
        let Some(offset) = offset else {
            return;
        };
        let buffer = self.read_view.buffer();
        let mut iter = buffer.iter_at_offset(offset);
        buffer.place_cursor(&iter);
        let view = self.read_view.clone();
        view.grab_focus();
        view.scroll_to_iter(&mut iter, 0.1, true, 0.0, 0.0);
    }

    /// Resolves the display heading for the current page state.
    fn read_display_title(&self) -> String {
        let (title, base) = {
            let state = self.state.borrow();
            let title = state
                .note
                .as_ref()
                .map_or_else(String::new, |note| note.title.clone());
            let base = state.selected_note.as_deref().and_then(|path| {
                let root = state.notebook.as_ref()?.root.as_path();
                let relative = path.strip_prefix(root).ok()?;
                page_base_from_content(relative)
            });
            (title, base)
        };
        let base = base.as_deref();
        resolved_display_title(&title, base, &self.title_placeholder(base))
    }

    /// Enters a page mode, rendering the current buffer when entering Read.
    fn enter_view_mode(&self, mode: ViewMode) {
        if mode == ViewMode::Read {
            self.render_read_view();
        }
        self.state.borrow_mut().view_mode = mode;
        self.apply_view_mode_widgets(mode);
        self.sync_controls();
    }

    /// Toggles Read and Edit modes, flushing pending edits before leaving Edit.
    fn toggle_edit(&self) {
        let mode = self.state.borrow().view_mode;
        match mode {
            ViewMode::Read => {
                self.enter_view_mode(ViewMode::Edit);
                self.focus_editor_view();
            }
            ViewMode::Edit => {
                if self.flush_pending_changes() {
                    self.enter_view_mode(ViewMode::Read);
                    self.focus_read_view();
                }
            }
        }
    }

    /// Saves the current buffer through the note module and updates the saved baseline.
    ///
    /// Implicit page drafts use [`save_new_note`] so their content file is
    /// created on the first autosave or flush. Returns false only when writing
    /// fails, showing the persistent save-failure banner.
    fn perform_save(&self) -> bool {
        let (path, note, draft) = {
            let state = self.state.borrow();
            (state.selected_note.clone(), state.note.clone(), state.draft)
        };
        let (Some(path), Some(note)) = (path, note) else {
            return true;
        };
        let body = self.current_body();
        if !draft && !buffer_is_modified(&body, &note.body) {
            return true;
        }
        let now = Local::now().fixed_offset();
        if draft {
            match save_new_note(&path, &note.title, &body, now) {
                Ok(saved) => {
                    {
                        let mut state = self.state.borrow_mut();
                        state.note = Some(saved);
                        state.draft = false;
                        state.save_error = None;
                    }
                    self.hide_save_banner();
                    let _ = self.reload_notebook_from_disk();
                    self.refresh_sidebar();
                    self.sync_controls();
                    true
                }
                Err(error) => {
                    self.record_save_error(&error);
                    false
                }
            }
        } else {
            let mut updated = note;
            updated.body = body;
            match save_note(&path, &mut updated, now) {
                Ok(()) => {
                    {
                        let mut state = self.state.borrow_mut();
                        state.note = Some(updated);
                        state.save_error = None;
                    }
                    self.hide_save_banner();
                    self.sync_controls();
                    true
                }
                Err(error) => {
                    self.record_save_error(&error);
                    false
                }
            }
        }
    }

    /// Shows the persistent save-failure banner with the latest error detail.
    fn record_save_error(&self, error: &NoteError) {
        let message = error.to_string();
        self.state.borrow_mut().save_error = Some(message.clone());
        self.save_banner.set_tooltip_text(Some(&message));
        self.save_banner.set_revealed(true);
    }

    /// Hides the save-failure banner and clears its error state.
    fn hide_save_banner(&self) {
        self.state.borrow_mut().save_error = None;
        self.save_banner.set_tooltip_text(None);
        self.save_banner.set_revealed(false);
    }

    /// Rebuilds sidebar rows from the current notebook and replaces the row index map.
    fn refresh_sidebar(&self) {
        let notebook = self.state.borrow().notebook.clone();
        let active = self.state.borrow().selected_note.clone();
        let Some(notebook) = notebook else {
            self.sidebar_list.remove_all();
            self.state.borrow_mut().sidebar_entries.clear();
            return;
        };
        let entries = rebuild_sidebar(&self.sidebar_list, &notebook, active.as_deref());
        self.state.borrow_mut().sidebar_entries = entries;
    }

    /// Updates widget visibility, sensitivity, labels, and accessible names to match shell state.
    ///
    /// Called after any state transition so header controls always reflect
    /// whether a notebook, note, history, or tasks view is active.
    fn sync_controls(&self) {
        let (has_notebook, has_note, mode, show_history, can_back, can_forward, showing_tasks) = {
            let state = self.state.borrow();
            (
                state.notebook.is_some(),
                state.note.is_some() && state.selected_note.is_some(),
                state.view_mode,
                state.history.len() > 1,
                state.history.can_go_back(),
                state.history.can_go_forward(),
                state.showing_tasks,
            )
        };
        self.back_button.set_visible(show_history);
        self.forward_button.set_visible(show_history);
        self.back_action.set_enabled(can_back);
        self.forward_action.set_enabled(can_forward);
        self.new_note_action.set_enabled(has_notebook);
        self.new_folder_action.set_enabled(has_notebook);
        self.note_menu_button
            .set_visible(has_note && !showing_tasks);
        self.edit_button.set_visible(has_note && !showing_tasks);
        self.edit_action.set_enabled(has_note && !showing_tasks);
        self.tasks_toggle.set_sensitive(has_notebook);
        self.set_tasks_toggle_active(showing_tasks);
        match mode {
            ViewMode::Read => {
                self.edit_button_content
                    .set_icon_name("document-edit-symbolic");
                self.edit_button_content.set_label("Edit");
                self.edit_button.set_tooltip_text(Some("Edit Markdown"));
                set_accessible_label(&self.edit_button, "Edit Page");
            }
            ViewMode::Edit => {
                self.edit_button_content
                    .set_icon_name("object-select-symbolic");
                self.edit_button_content.set_label("Done");
                self.edit_button.set_tooltip_text(Some("Finish Editing"));
                set_accessible_label(&self.edit_button, "Done Editing");
            }
        }
    }

    /// Returns the canonical root of the active notebook, if any.
    pub(super) fn notebook_root(&self) -> Option<PathBuf> {
        self.state
            .borrow()
            .notebook
            .as_ref()
            .map(|notebook| notebook.root.clone())
    }

    /// Re-scans the active notebook and replaces its tree, showing a toast on failure.
    pub(super) fn reload_notebook_from_disk(&self) -> bool {
        let Some(root) = self.notebook_root() else {
            return false;
        };
        scan_notebook(&root).map_or_else(
            |_| {
                self.show_toast("Couldn't refresh notebook");
                false
            },
            |notebook| {
                self.state.borrow_mut().notebook = Some(notebook);
                true
            },
        )
    }

    /// Updates the tasks toggle without triggering its user-facing `toggled` handler.
    pub(super) fn set_tasks_toggle_active(&self, active: bool) {
        self.state.borrow_mut().transient.updating_tasks_toggle = true;
        self.tasks_toggle.set_active(active);
        self.state.borrow_mut().transient.updating_tasks_toggle = false;
    }

    /// Refreshes the no-page placeholder and window subtitle after notebook disk changes.
    pub(super) fn refresh_empty_state(&self) {
        let (has_selection, showing_tasks, has_pages, subtitle) = {
            let state = self.state.borrow();
            let has_pages = state.notebook.as_ref().is_some_and(Notebook::has_pages);
            let subtitle = state
                .notebook
                .as_ref()
                .and_then(|notebook| notebook.root.file_name())
                .map_or_else(String::new, |name| name.to_string_lossy().into_owned());
            (
                state.selected_note.is_some(),
                state.showing_tasks,
                has_pages,
                subtitle,
            )
        };
        if has_selection || showing_tasks {
            return;
        }
        self.window_title.set_subtitle(&subtitle);
        let page = if has_pages {
            "selection"
        } else {
            "empty-notebook"
        };
        self.content_stack.set_visible_child_name(page);
    }

    /// Returns the active page's notebook-relative base path, if a page is open.
    pub(super) fn selected_page_base(&self) -> Option<PathBuf> {
        let state = self.state.borrow();
        let root = state.notebook.as_ref()?.root.as_path();
        let selected = state.selected_note.as_deref()?;
        let relative = selected.strip_prefix(root).ok()?;
        page_base_from_content(relative)
    }

    /// Returns the parent page base for a new note/folder: the active page or the notebook root.
    pub(super) fn new_note_target_base(&self) -> PathBuf {
        if self.state.borrow().showing_tasks {
            PathBuf::new()
        } else {
            self.selected_page_base().unwrap_or_default()
        }
    }

    /// Opens a notebook-relative note path in a specific mode, returning false if no notebook is open.
    pub(super) fn open_relative_note_with_mode(&self, relative: &Path, mode: ViewMode) -> bool {
        let Some(root) = self.notebook_root() else {
            return false;
        };
        self.open_note_inner(&root.join(relative), true, Some(mode));
        true
    }

    fn show_about(&self) {
        let about = adw::AboutDialog::builder()
            .application_name("Cartapacio")
            .application_icon(APP_ID)
            .developer_name("Cartapacio Contributors")
            .version(env!("CARGO_PKG_VERSION"))
            .comments("A native GNOME notebook for Markdown notes")
            .build();
        about.present(Some(&self.window));
    }

    /// Focuses the inline page title field on the next idle turn.
    pub(super) fn focus_title_entry(&self) {
        let entry = self.note_title_entry.clone();
        let _ = glib::idle_add_local_once(move || {
            let _ = entry.grab_focus();
        });
    }

    /// Focuses the Markdown source editor on the next idle turn.
    fn focus_editor_view(&self) {
        let view = self.editor_view.clone();
        let _ = glib::idle_add_local_once(move || {
            let _ = view.grab_focus();
        });
    }

    /// Focuses the Read view on the next idle turn.
    pub(super) fn focus_read_view(&self) {
        let view = self.read_view.clone();
        let _ = glib::idle_add_local_once(move || {
            let _ = view.grab_focus();
        });
    }

    fn show_toast(&self, title: &str) {
        self.toast_overlay.add_toast(adw::Toast::new(title));
    }

    /// Persists last notebook, non-maximized geometry, and maximized flag, ignoring save errors.
    ///
    /// While maximized, the last known normal width and height are kept so
    /// unmaximizing after restart does not restore full-screen dimensions.
    fn save_state(&self) {
        let mut state = self.state.borrow_mut();
        let Some(path) = state.state_path.clone() else {
            return;
        };

        let maximized = self.window.is_maximized();
        if !maximized {
            let width = self.window.width();
            let height = self.window.height();
            if width > 0 && height > 0 {
                state.normal_width = width;
                state.normal_height = height;
            }
        }

        let app_state = AppState {
            last_notebook: state
                .notebook
                .as_ref()
                .map(|notebook| notebook.root.clone()),
            window_width: state.normal_width,
            window_height: state.normal_height,
            maximized,
        };
        let _ = app_state.save(&path);
    }
}

/// Reads the active theme colors, contrast flag, and device scale for Read view.
fn read_preview_context(view: &gtk::TextView) -> PreviewContext {
    let foreground = rgba_hex(view.color());
    let style_manager = adw::StyleManager::default();
    let background = if style_manager.is_dark() {
        "#1d1d1d"
    } else {
        "#ffffff"
    };
    PreviewContext {
        foreground_color: foreground,
        background_color: background.to_owned(),
        high_contrast: style_manager.is_high_contrast(),
        scale: f64::from(view.scale_factor().max(1)),
    }
}

/// Formats an opaque GTK RGBA color as lowercase `#rrggbb`.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn rgba_hex(color: gtk::gdk::RGBA) -> String {
    let channel = |value: f32| -> u8 { (value.clamp(0.0, 1.0) * 255.0).round() as u8 };
    format!(
        "#{:02x}{:02x}{:02x}",
        channel(color.red()),
        channel(color.green()),
        channel(color.blue())
    )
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

/// Resolves the display title for a page title, page base, and fallback placeholder.
fn resolved_display_title(title: &str, base: Option<&Path>, fallback: &str) -> String {
    match base {
        Some(base) => page_display_title(title, base),
        None if title.trim().is_empty() => fallback.to_owned(),
        None => title.to_owned(),
    }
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

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::{
        NOTE_MENU_ITEMS, ViewMode, buffer_is_modified, coordinate_to_i32, is_context_menu_key,
        resolved_display_title,
    };
    use gtk4 as gtk;

    #[test]
    fn view_mode_maps_to_page_stack_child() {
        assert_eq!(ViewMode::Read.stack_child(), "read");
        assert_eq!(ViewMode::Edit.stack_child(), "edit");
    }

    #[test]
    fn resolved_display_title_follows_page_fallbacks() {
        assert_eq!(
            resolved_display_title("Welcome", Some(Path::new("welcome")), "Fallback"),
            "Welcome"
        );
        assert_eq!(
            resolved_display_title("", Some(Path::new("unnamed-page-2")), "Fallback"),
            "Unnamed Page 2"
        );
        assert_eq!(
            resolved_display_title("", Some(Path::new("Projects")), "Fallback"),
            "Projects"
        );
        assert_eq!(resolved_display_title("", None, "Page Title"), "Page Title");
    }

    #[test]
    fn buffer_dirty_state_compares_against_loaded_baseline() {
        assert!(!buffer_is_modified("Body\n", "Body\n"));
        assert!(buffer_is_modified("Body", "Body\n"));
        assert!(!buffer_is_modified("", ""));
        assert!(buffer_is_modified("changed", ""));
        assert!(!buffer_is_modified("reverted", "reverted"));
    }

    #[test]
    fn note_menu_items_keep_labels_order_and_actions() {
        assert_eq!(
            NOTE_MENU_ITEMS,
            [
                ("_Move…", "move-note"),
                ("_Properties", "properties"),
                ("_Delete", "delete-note"),
            ]
        );
    }

    #[test]
    fn context_menu_keys_match_menu_and_shift_f10() {
        assert!(is_context_menu_key(
            gtk::gdk::Key::Menu,
            gtk::gdk::ModifierType::empty()
        ));
        assert!(is_context_menu_key(
            gtk::gdk::Key::ContextMenu,
            gtk::gdk::ModifierType::empty()
        ));
        assert!(is_context_menu_key(
            gtk::gdk::Key::F10,
            gtk::gdk::ModifierType::SHIFT_MASK
        ));
        assert!(!is_context_menu_key(
            gtk::gdk::Key::F10,
            gtk::gdk::ModifierType::empty()
        ));
        assert!(!is_context_menu_key(
            gtk::gdk::Key::Return,
            gtk::gdk::ModifierType::SHIFT_MASK
        ));
    }

    #[test]
    fn pointer_coordinate_rounds_to_row_index() {
        assert_eq!(coordinate_to_i32(12.6), Some(13));
        assert_eq!(coordinate_to_i32(0.0), Some(0));
        assert_eq!(coordinate_to_i32(-1.2), Some(-1));
    }
}
