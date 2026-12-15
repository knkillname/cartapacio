use std::cell::RefCell;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::links::{LinkError, LinkTarget, NavigationHistory, resolve_link};
use cartapacio::markdown::parse_markdown;
use cartapacio::note::{Note, load_note, save_note};
use cartapacio::notebook::{Notebook, Section, scan_notebook};
use cartapacio::preview::render_document;
use cartapacio::state::AppState;
use cartapacio::tasks::PendingTask;

mod journal_ui;
mod manage;
mod preview_view;
mod sidebar;
mod tasks_ui;

use preview_view::{apply_preview, link_destination_at_iter, link_destination_at_position};
use sidebar::{SidebarEntry, note_target_at, rebuild_sidebar, section_target_at};
use tasks_ui::{build_tasks_page, connect_tasks_ui};

const APP_ID: &str = "io.github.cartapacio.Cartapacio";
const CONTENT_MAX_WIDTH: i32 = 720;
const COMPACT_BREAKPOINT: &str = "max-width: 720sp";
const MIN_SIDEBAR_WIDTH: f64 = 200.0;
const MAX_SIDEBAR_WIDTH: f64 = 300.0;
const ILLUSTRATION_BYTES: &[u8] = include_bytes!("../assets/notebook-illustration.svg");
const NOTE_MENU_ITEMS: [(&str, &str); 3] = [
    ("_Rename…", "rename-note"),
    ("_Move…", "move-note"),
    ("_Delete", "delete-note"),
];
const REQUIRED_ICONS: &[&str] = &[
    "open-menu-symbolic",
    "document-save-symbolic",
    "document-print-preview-symbolic",
    "document-new-symbolic",
    "document-edit-symbolic",
    "go-previous-symbolic",
    "go-next-symbolic",
    "checkbox-checked-symbolic",
    "checkbox-symbolic",
    "dialog-error-symbolic",
    "dialog-warning-symbolic",
    "document-open-symbolic",
    "folder-symbolic",
    "text-x-generic-symbolic",
    APP_ID,
];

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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FolderPurpose {
    Open,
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ViewMode {
    Editor,
    Preview,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HistoryDirection {
    Back,
    Forward,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum PendingAction {
    OpenNote(PathBuf),
    PromptFolder(FolderPurpose),
    NewNote(PathBuf),
    RenameNote(PathBuf),
    MoveNote(PathBuf),
    DeleteNote(PathBuf),
    History(HistoryDirection),
    TodayJournal,
    JournalDate,
    ShowTasks,
    CloseWindow,
}

#[derive(Debug, Default)]
struct TransientState {
    loading_note: bool,
    updating_tasks_toggle: bool,
}

type TaskCell = Rc<RefCell<Option<PendingTask>>>;
type TaskRowCells = Rc<RefCell<HashMap<usize, TaskCell>>>;

struct ShellState {
    notebook: Option<Notebook>,
    state_path: Option<PathBuf>,
    normal_width: i32,
    normal_height: i32,
    selected_note: Option<PathBuf>,
    note: Option<Note>,
    modified: bool,
    view_mode: ViewMode,
    pending_action: Option<PendingAction>,
    selected_section: Option<PathBuf>,
    sidebar_entries: Vec<SidebarEntry>,
    history: NavigationHistory,
    showing_tasks: bool,
    pending_tasks: Vec<PendingTask>,
    transient: TransientState,
}

struct ShellUi {
    window: adw::ApplicationWindow,
    toast_overlay: adw::ToastOverlay,
    sidebar_list: gtk::ListBox,
    content_stack: gtk::Stack,
    window_title: adw::WindowTitle,
    note_error_page: adw::StatusPage,
    editor_stack: gtk::Stack,
    editor_view: gtk::TextView,
    preview_view: gtk::TextView,
    note_title_label: gtk::Label,
    preview_button: gtk::Button,
    save_button: gtk::Button,
    note_menu_button: gtk::MenuButton,
    back_button: gtk::Button,
    forward_button: gtk::Button,
    tasks_toggle: gtk::ToggleButton,
    tasks_stack: gtk::Stack,
    tasks_list_view: gtk::ListView,
    task_row_cells: TaskRowCells,
    save_action: gio::SimpleAction,
    toggle_preview_action: gio::SimpleAction,
    new_note_action: gio::SimpleAction,
    new_folder_action: gio::SimpleAction,
    back_action: gio::SimpleAction,
    forward_action: gio::SimpleAction,
    state: Rc<RefCell<ShellState>>,
}

struct ContentWidgets {
    stack: gtk::Stack,
    window_title: adw::WindowTitle,
    note_error_page: adw::StatusPage,
    editor_stack: gtk::Stack,
    editor_view: gtk::TextView,
    preview_view: gtk::TextView,
    note_title_label: gtk::Label,
    tasks_stack: gtk::Stack,
    tasks_list_view: gtk::ListView,
}

struct HeaderActions {
    preview: gtk::Button,
    save: gtk::Button,
    new_note: gtk::Button,
    note_menu: gtk::MenuButton,
    back: gtk::Button,
    forward: gtk::Button,
    tasks: gtk::ToggleButton,
}

pub fn build_ui(app: &adw::Application) {
    ensure_icon_theme_fallback();
    let state_path = AppState::path();
    let loaded_state = state_path
        .as_deref()
        .map_or_else(AppState::default, AppState::load);

    app.set_accels_for_action("win.open-notebook", &["<Control>o"]);
    app.set_accels_for_action("win.new-note", &["<Control>n"]);
    app.set_accels_for_action("win.save-note", &["<Control>s"]);
    app.set_accels_for_action("win.go-back", &["<Alt>Left"]);
    app.set_accels_for_action("win.go-forward", &["<Alt>Right"]);
    app.set_accels_for_action("win.today-journal", &["<Control>j"]);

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

    let save_action = disabled_action("save-note");
    let toggle_preview_action = disabled_action("toggle-preview");
    let new_note_action = disabled_action("new-note");
    let new_folder_action = disabled_action("new-folder");
    let back_action = disabled_action("go-back");
    let forward_action = disabled_action("go-forward");

    let ui = Rc::new(ShellUi {
        window: window.clone(),
        toast_overlay,
        sidebar_list,
        content_stack: content.stack,
        window_title: content.window_title,
        note_error_page: content.note_error_page,
        editor_stack: content.editor_stack,
        editor_view: content.editor_view,
        preview_view: content.preview_view,
        note_title_label: content.note_title_label,
        preview_button: actions.preview,
        save_button: actions.save,
        note_menu_button: actions.note_menu,
        back_button: actions.back,
        forward_button: actions.forward,
        tasks_toggle: actions.tasks,
        tasks_stack: content.tasks_stack,
        tasks_list_view: content.tasks_list_view,
        task_row_cells: Rc::new(RefCell::new(HashMap::new())),
        save_action,
        toggle_preview_action,
        new_note_action,
        new_folder_action,
        back_action,
        forward_action,
        state: Rc::new(RefCell::new(ShellState {
            notebook: None,
            state_path,
            normal_width: loaded_state.window_width,
            normal_height: loaded_state.window_height,
            selected_note: None,
            note: None,
            modified: false,
            view_mode: ViewMode::Editor,
            pending_action: None,
            selected_section: None,
            sidebar_entries: Vec::new(),
            history: NavigationHistory::default(),
            showing_tasks: false,
            pending_tasks: Vec::new(),
            transient: TransientState::default(),
        })),
    });

    connect_actions(&window, &ui);
    connect_editor_and_sidebar(&ui);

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

fn disabled_action(name: &str) -> gio::SimpleAction {
    let action = gio::SimpleAction::new(name, None);
    action.set_enabled(false);
    action
}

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
    menu.append(Some("_Open Notebook…"), Some("win.open-notebook"));
    menu.append(Some("_New Notebook…"), Some("win.new-notebook"));
    menu.append(Some("_New Folder…"), Some("win.new-folder"));
    menu.append(Some("_Today's Journal"), Some("win.today-journal"));
    menu.append(Some("_Journal for Date…"), Some("win.journal-date"));
    menu.append(Some("_About Cartapacio"), Some("win.about"));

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
    let save_button = gtk::Button::from_icon_name("document-save-symbolic");
    save_button.set_action_name(Some("win.save-note"));
    save_button.set_tooltip_text(Some("Save Note"));
    set_accessible_label(&save_button, "Save Note");
    save_button.set_visible(false);

    let preview_button = gtk::Button::from_icon_name("document-print-preview-symbolic");
    preview_button.set_action_name(Some("win.toggle-preview"));
    preview_button.set_tooltip_text(Some("Preview Markdown"));
    set_accessible_label(&preview_button, "Preview Markdown");
    preview_button.set_visible(false);

    let new_note_button = gtk::Button::from_icon_name("document-new-symbolic");
    new_note_button.set_action_name(Some("win.new-note"));
    new_note_button.set_tooltip_text(Some("New Note…"));
    set_accessible_label(&new_note_button, "New Note…");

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
        preview: preview_button,
        save: save_button,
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
    let folder_empty_page = build_empty_folder_page();
    stack.add_named(&folder_empty_page, Some("folder-empty"));

    let note_error_page = build_note_error_page();
    stack.add_named(&note_error_page, Some("note-error"));

    let editor_view = build_editor_view();
    let preview_view = build_preview_view();
    let editor_stack = build_editor_stack(&editor_view, &preview_view);
    let note_title_label = build_note_title_label();
    let note_page = build_note_page(&note_title_label, &editor_stack);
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
        preview_view,
        note_title_label,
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

fn build_preview_view() -> gtk::TextView {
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
    view
}

fn build_editor_stack(editor_view: &gtk::TextView, preview_view: &gtk::TextView) -> gtk::Stack {
    let editor_scroll = gtk::ScrolledWindow::new();
    editor_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    editor_scroll.set_vexpand(true);
    editor_scroll.set_hexpand(true);
    editor_scroll.set_child(Some(editor_view));

    let preview_scroll = gtk::ScrolledWindow::new();
    preview_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    preview_scroll.set_vexpand(true);
    preview_scroll.set_hexpand(true);
    preview_scroll.set_child(Some(preview_view));

    let stack = gtk::Stack::new();
    stack.set_vexpand(true);
    stack.set_hexpand(true);
    stack.add_named(&editor_scroll, Some("editor"));
    stack.add_named(&preview_scroll, Some("preview"));
    stack.set_visible_child_name("editor");
    stack
}

fn build_note_title_label() -> gtk::Label {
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

fn build_note_page(title_label: &gtk::Label, editor_stack: &gtk::Stack) -> gtk::Box {
    let container = gtk::Box::new(gtk::Orientation::Vertical, 0);
    container.set_hexpand(true);
    container.set_vexpand(true);
    container.append(title_label);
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
    header.pack_end(&actions.save);
    header.pack_end(&actions.preview);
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
    page.set_title("No Notes");
    page.set_description(Some("Add Markdown files to this folder to see them here"));
    page
}

fn build_selection_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_icon_name(Some("text-x-generic-symbolic"));
    page.set_title("Select a Note");
    page.set_description(Some("Choose a note from the sidebar"));
    page
}

fn build_empty_folder_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_icon_name(Some("folder-symbolic"));
    page.set_title("Empty Folder");
    page.set_description(Some(
        "This folder has no notes. Create a note to start writing",
    ));
    let button = action_button("New Note…", "win.new-note", true);
    page.set_child(Some(&button));
    page
}

fn load_illustration() -> Option<gtk::gdk::Texture> {
    let bytes = glib::Bytes::from_static(ILLUSTRATION_BYTES);
    gtk::gdk::Texture::from_bytes(&bytes).ok()
}

fn add_action<F>(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>, name: &str, callback: F)
where
    F: Fn(&Rc<ShellUi>) + 'static,
{
    let action = gio::SimpleAction::new(name, None);
    let ui = Rc::clone(ui);
    action.connect_activate(move |_, _| callback(&ui));
    window.add_action(&action);
}

fn add_open_note_action(
    window: &adw::ApplicationWindow,
    ui: &Rc<ShellUi>,
    name: &str,
    action: fn(&Rc<ShellUi>, PathBuf),
) {
    add_action(window, ui, name, move |ui| {
        if let Some(path) = ui.state.borrow().selected_note.clone() {
            action(ui, path);
        }
    });
}

fn connect_actions(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>) {
    add_action(window, ui, "open-notebook", |ui| {
        ui.request_prompt_folder(FolderPurpose::Open);
    });
    add_action(window, ui, "new-notebook", |ui| {
        ui.request_prompt_folder(FolderPurpose::New);
    });
    add_action(window, ui, "about", |ui| ui.show_about());
    add_open_note_action(window, ui, "rename-note", ShellUi::request_rename_note);
    add_open_note_action(window, ui, "move-note", ShellUi::request_move_note);
    add_open_note_action(window, ui, "delete-note", ShellUi::request_delete_note);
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
        .connect_activate(move |_, _| ui_new_folder.show_new_folder_dialog());
    window.add_action(&ui.new_folder_action);

    let ui_save = Rc::clone(ui);
    ui.save_action
        .connect_activate(move |_, _| ui_save.save_current_note());
    window.add_action(&ui.save_action);

    let ui_toggle = Rc::clone(ui);
    ui.toggle_preview_action
        .connect_activate(move |_, _| ui_toggle.toggle_preview());
    window.add_action(&ui.toggle_preview_action);

    let ui_back = Rc::clone(ui);
    ui.back_action
        .connect_activate(move |_, _| ui_back.request_history(HistoryDirection::Back));
    window.add_action(&ui.back_action);

    let ui_forward = Rc::clone(ui);
    ui.forward_action
        .connect_activate(move |_, _| ui_forward.request_history(HistoryDirection::Forward));
    window.add_action(&ui.forward_action);
}

fn connect_editor_and_sidebar(ui: &Rc<ShellUi>) {
    let ui_changed = Rc::clone(ui);
    ui.editor_view
        .buffer()
        .connect_changed(move |_| ui_changed.on_editor_changed());

    let ui_activate = Rc::clone(ui);
    ui.sidebar_list.connect_row_activated(move |_, row| {
        let index = usize::try_from(row.index()).ok();
        let entry = index.and_then(|index| {
            ui_activate
                .state
                .borrow()
                .sidebar_entries
                .get(index)
                .cloned()
        });
        if let Some(SidebarEntry::Note(path)) = entry {
            ui_activate.request_open_note(path);
        }
    });

    connect_sidebar_context_menu(ui);
    connect_preview_links(ui);
    connect_tasks_ui(ui);

    let ui_select = Rc::clone(ui);
    ui.sidebar_list.connect_row_selected(move |_, row| {
        let Some(row) = row else {
            return;
        };
        let index = usize::try_from(row.index()).ok();
        let entry =
            index.and_then(|index| ui_select.state.borrow().sidebar_entries.get(index).cloned());
        match entry {
            Some(SidebarEntry::Section(path)) => {
                ui_select.state.borrow_mut().selected_section = Some(path.clone());
                ui_select.show_folder_content(&path);
            }
            Some(SidebarEntry::Note(_)) => {
                ui_select.state.borrow_mut().selected_section = None;
            }
            None => {}
        }
    });
}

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

fn open_sidebar_context_menu(ui: &Rc<ShellUi>, row: &gtk::ListBoxRow) -> bool {
    let Some(index) = usize::try_from(row.index()).ok() else {
        return false;
    };
    let (note_path, section_path) = {
        let state = ui.state.borrow();
        (
            note_target_at(&state.sidebar_entries, index),
            section_target_at(&state.sidebar_entries, index),
        )
    };
    match (note_path, section_path) {
        (Some(path), _) => {
            ui.show_note_context_menu(row, &path);
            true
        }
        (None, Some(path)) => {
            ui.show_folder_context_menu(row, &path);
            true
        }
        (None, None) => false,
    }
}

fn coordinate_to_i32(value: f64) -> Option<i32> {
    value.round().to_string().parse().ok()
}

fn is_context_menu_key(key: gtk::gdk::Key, state: gtk::gdk::ModifierType) -> bool {
    matches!(key, gtk::gdk::Key::Menu | gtk::gdk::Key::ContextMenu)
        || (key == gtk::gdk::Key::F10 && state.contains(gtk::gdk::ModifierType::SHIFT_MASK))
}

fn connect_close_request(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>) {
    let ui_close = Rc::clone(ui);
    window.connect_close_request(move |_| {
        if ui_close.state.borrow().modified {
            ui_close.state.borrow_mut().pending_action = Some(PendingAction::CloseWindow);
            ui_close.show_unsaved_dialog();
            glib::Propagation::Stop
        } else {
            ui_close.save_state();
            glib::Propagation::Proceed
        }
    });
}

fn connect_preview_links(ui: &Rc<ShellUi>) {
    ui.preview_view.set_has_tooltip(true);
    let view_tooltip = ui.preview_view.clone();
    ui.preview_view
        .connect_query_tooltip(move |_, x, y, _, tooltip| {
            link_destination_at_position(&view_tooltip, f64::from(x), f64::from(y)).is_some_and(
                |destination| {
                    tooltip.set_text(Some(&destination));
                    true
                },
            )
        });

    let motion = gtk::EventControllerMotion::new();
    let view_motion = ui.preview_view.clone();
    motion.connect_motion(move |_, x, y| {
        let cursor = link_destination_at_position(&view_motion, x, y).map(|_| "pointer");
        view_motion.set_cursor_from_name(cursor);
    });
    let view_leave = ui.preview_view.clone();
    motion.connect_leave(move |_| {
        view_leave.set_cursor_from_name(None);
    });
    ui.preview_view.add_controller(motion);

    let click = gtk::GestureClick::new();
    click.set_button(1);
    let ui_click = Rc::clone(ui);
    let view_click = ui.preview_view.clone();
    click.connect_released(move |_, n_press, x, y| {
        if n_press == 1
            && let Some(destination) = link_destination_at_position(&view_click, x, y)
        {
            ui_click.activate_link(&destination);
        }
    });
    ui.preview_view.add_controller(click);

    let keys = gtk::EventControllerKey::new();
    let ui_keys = Rc::clone(ui);
    keys.connect_key_pressed(move |_, key, _, _| {
        if matches!(key, gtk::gdk::Key::Return | gtk::gdk::Key::KP_Enter) {
            let buffer = ui_keys.preview_view.buffer();
            let iter = buffer.iter_at_mark(&buffer.get_insert());
            if let Some(destination) = link_destination_at_iter(&iter) {
                ui_keys.activate_link(&destination);
                return glib::Propagation::Stop;
            }
        }
        glib::Propagation::Proceed
    });
    ui.preview_view.add_controller(keys);
}

impl ShellUi {
    fn request_prompt_folder(self: &Rc<Self>, purpose: FolderPurpose) {
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::PromptFolder(purpose));
            self.show_unsaved_dialog();
        } else {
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

    fn open_selected_folder(&self, path: &Path, purpose: FolderPurpose) {
        match scan_notebook(path) {
            Ok(notebook) => {
                if purpose == FolderPurpose::New && notebook.has_notes() {
                    self.show_toast("Folder already contains notes");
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

    fn apply_notebook(&self, notebook: Notebook) {
        let subtitle = notebook
            .root
            .file_name()
            .map_or_else(String::new, |name| name.to_string_lossy().into_owned());
        self.window_title.set_subtitle(&subtitle);
        {
            let mut state = self.state.borrow_mut();
            state.notebook = Some(notebook);
            state.selected_note = None;
            state.note = None;
            state.modified = false;
            state.view_mode = ViewMode::Editor;
            state.pending_action = None;
            state.selected_section = None;
            state.history = NavigationHistory::default();
            state.showing_tasks = false;
            state.transient.updating_tasks_toggle = false;
            state.pending_tasks.clear();
        }
        self.clear_editor();
        self.note_title_label.set_label("");
        self.editor_stack.set_visible_child_name("editor");
        let has_notes = self
            .state
            .borrow()
            .notebook
            .as_ref()
            .is_some_and(Notebook::has_notes);
        let page = if has_notes {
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
        self.preview_view.buffer().set_text("");
    }

    fn request_open_note(self: &Rc<Self>, path: PathBuf) {
        {
            let state = self.state.borrow();
            if state.selected_note.as_ref() == Some(&path)
                && (state.modified || state.note.is_some())
            {
                return;
            }
        }
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::OpenNote(path));
            self.show_unsaved_dialog();
        } else {
            self.open_note(&path);
        }
    }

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
                self.request_open_note(root.join(relative_path));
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

    fn request_history(self: &Rc<Self>, direction: HistoryDirection) {
        if !self.history_available(direction) {
            return;
        }
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::History(direction));
            self.show_unsaved_dialog();
        } else {
            self.perform_history(direction);
        }
    }

    fn perform_history(&self, direction: HistoryDirection) {
        let Some(target) = self.history_target(direction) else {
            return;
        };
        if load_note(&target).is_err() {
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
        self.open_note_inner(&target, false);
    }

    fn open_note(&self, path: &Path) {
        self.open_note_inner(path, true);
    }

    fn open_note_inner(&self, path: &Path, record_history: bool) {
        match load_note(path) {
            Ok(note) => {
                self.set_editor_text(&note.body);
                self.preview_view.buffer().set_text("");
                self.set_note_state(path, Some(note.clone()));
                self.editor_stack.set_visible_child_name("editor");
                self.note_title_label.set_label(&note.title);
                self.window_title.set_subtitle(&note.title);
                self.content_stack.set_visible_child_name("note");
                if record_history {
                    self.state.borrow_mut().history.push(path.to_path_buf());
                }
            }
            Err(error) => {
                self.set_editor_text("");
                self.preview_view.buffer().set_text("");
                self.set_note_state(path, None);
                self.editor_stack.set_visible_child_name("editor");
                self.note_title_label.set_label("");
                let display = self.display_note_path(path);
                self.note_error_page.set_description(Some(&format!(
                    "{display} could not be opened: {error}. Fix the file and try again"
                )));
                self.window_title.set_subtitle(&display);
                self.content_stack.set_visible_child_name("note-error");
            }
        }
        self.refresh_sidebar();
        self.sync_controls();
    }

    fn set_editor_text(&self, text: &str) {
        self.state.borrow_mut().transient.loading_note = true;
        self.editor_view.buffer().set_text(text);
        self.state.borrow_mut().transient.loading_note = false;
    }

    fn set_note_state(&self, path: &Path, note: Option<Note>) {
        let mut state = self.state.borrow_mut();
        state.transient.loading_note = false;
        state.selected_note = Some(path.to_path_buf());
        state.note = note;
        state.modified = false;
        state.view_mode = ViewMode::Editor;
        state.pending_action = None;
        state.selected_section = None;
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

    fn on_editor_changed(&self) {
        let should_sync = {
            let mut state = self.state.borrow_mut();
            if state.transient.loading_note
                || state.selected_note.is_none()
                || state.note.is_none()
                || state.modified
            {
                false
            } else {
                state.modified = true;
                true
            }
        };
        if should_sync {
            self.sync_controls();
        }
    }

    fn toggle_preview(&self) {
        let view_mode = self.state.borrow().view_mode;
        match view_mode {
            ViewMode::Editor => {
                let buffer = self.editor_view.buffer();
                let text = buffer
                    .text(&buffer.start_iter(), &buffer.end_iter(), true)
                    .to_string();
                let document = render_document(&parse_markdown(&text));
                apply_preview(&self.preview_view.buffer(), &document);
                self.editor_stack.set_visible_child_name("preview");
                self.state.borrow_mut().view_mode = ViewMode::Preview;
            }
            ViewMode::Preview => {
                self.editor_stack.set_visible_child_name("editor");
                self.state.borrow_mut().view_mode = ViewMode::Editor;
            }
        }
        self.sync_controls();
    }

    fn save_current_note(&self) {
        let _ = self.perform_save();
    }

    fn perform_save(&self) -> bool {
        let path = self.state.borrow().selected_note.clone();
        let note = self.state.borrow().note.clone();
        let (Some(path), Some(mut note)) = (path, note) else {
            return false;
        };
        let buffer = self.editor_view.buffer();
        note.body = buffer
            .text(&buffer.start_iter(), &buffer.end_iter(), true)
            .to_string();
        let now = Local::now().fixed_offset();
        match save_note(&path, &mut note, now) {
            Ok(()) => {
                {
                    let mut state = self.state.borrow_mut();
                    state.note = Some(note);
                    state.modified = false;
                }
                self.sync_controls();
                true
            }
            Err(error) => {
                self.show_save_error(&error);
                false
            }
        }
    }

    fn show_save_error(&self, error: &cartapacio::note::NoteError) {
        let dialog = adw::AlertDialog::new(Some("Couldn't save note"), Some(&error.to_string()));
        dialog.add_response("close", "Close");
        dialog.set_default_response(Some("close"));
        dialog.set_close_response("close");
        dialog.present(Some(&self.window));
    }

    fn show_unsaved_dialog(self: &Rc<Self>) {
        let dialog = adw::AlertDialog::new(
            Some("Save Changes?"),
            Some("Your changes will be lost if you don't save them"),
        );
        dialog.add_response("cancel", "Cancel");
        dialog.add_response("discard", "Discard");
        dialog.add_response("save", "Save");
        dialog.set_response_appearance("discard", adw::ResponseAppearance::Destructive);
        dialog.set_response_appearance("save", adw::ResponseAppearance::Suggested);
        dialog.set_default_response(Some("save"));
        dialog.set_close_response("cancel");

        let ui = Rc::clone(self);
        let parent = ui.window.clone();
        dialog.choose(Some(&parent), None::<&gio::Cancellable>, move |response| {
            ui.handle_unsaved_response(response.as_str());
        });
    }

    fn handle_unsaved_response(self: &Rc<Self>, response: &str) {
        let pending = self.state.borrow_mut().pending_action.take();
        match response {
            "save" => {
                if self.perform_save() {
                    self.continue_pending(pending);
                } else {
                    self.restore_sidebar_after_cancel(pending.as_ref());
                    self.sync_controls();
                }
            }
            "discard" => {
                self.revert_editor_to_loaded_note();
                self.sync_controls();
                self.continue_pending(pending);
            }
            _ => {
                self.restore_sidebar_after_cancel(pending.as_ref());
                self.sync_controls();
            }
        }
    }

    fn restore_sidebar_after_cancel(&self, pending: Option<&PendingAction>) {
        if matches!(pending, Some(PendingAction::OpenNote(_))) {
            self.refresh_sidebar();
        }
    }

    fn continue_pending(self: &Rc<Self>, pending: Option<PendingAction>) {
        match pending {
            Some(PendingAction::OpenNote(path)) => self.open_note(&path),
            Some(PendingAction::PromptFolder(purpose)) => self.prompt_folder(purpose),
            Some(PendingAction::NewNote(section)) => self.show_new_note_dialog(&section),
            Some(PendingAction::RenameNote(path)) => self.show_rename_note_dialog(&path),
            Some(PendingAction::MoveNote(path)) => self.show_move_note_dialog(&path),
            Some(PendingAction::DeleteNote(path)) => self.perform_delete_note(&path),
            Some(PendingAction::History(direction)) => self.perform_history(direction),
            Some(PendingAction::TodayJournal) => self.perform_today_journal(),
            Some(PendingAction::JournalDate) => self.show_journal_date_dialog(),
            Some(PendingAction::ShowTasks) => self.show_tasks_view(),
            Some(PendingAction::CloseWindow) => {
                self.save_state();
                self.window.close();
            }
            None => {}
        }
    }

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

    fn sync_controls(&self) {
        let (
            has_notebook,
            has_note,
            modified,
            mode,
            show_history,
            can_back,
            can_forward,
            showing_tasks,
        ) = {
            let state = self.state.borrow();
            (
                state.notebook.is_some(),
                state.note.is_some() && state.selected_note.is_some(),
                state.modified,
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
        self.save_button.set_visible(has_note && !showing_tasks);
        self.preview_button.set_visible(has_note && !showing_tasks);
        self.save_action
            .set_enabled(has_note && modified && !showing_tasks);
        self.toggle_preview_action
            .set_enabled(has_note && !showing_tasks);
        self.tasks_toggle.set_sensitive(has_notebook);
        self.set_tasks_toggle_active(showing_tasks);
        match mode {
            ViewMode::Editor => {
                self.preview_button
                    .set_icon_name("document-print-preview-symbolic");
                self.preview_button
                    .set_tooltip_text(Some("Preview Markdown"));
                set_accessible_label(&self.preview_button, "Preview Markdown");
            }
            ViewMode::Preview => {
                self.preview_button.set_icon_name("document-edit-symbolic");
                self.preview_button.set_tooltip_text(Some("Edit Markdown"));
                set_accessible_label(&self.preview_button, "Edit Markdown");
            }
        }
    }

    fn revert_editor_to_loaded_note(&self) {
        let note = self.state.borrow().note.clone();
        let body = note.map_or_else(String::new, |note| note.body);
        self.set_editor_text(&body);
        self.state.borrow_mut().modified = false;
        if self.state.borrow().view_mode == ViewMode::Preview {
            let buffer = self.editor_view.buffer();
            let text = buffer
                .text(&buffer.start_iter(), &buffer.end_iter(), true)
                .to_string();
            let document = render_document(&parse_markdown(&text));
            apply_preview(&self.preview_view.buffer(), &document);
        }
    }

    pub(super) fn notebook_root(&self) -> Option<PathBuf> {
        self.state
            .borrow()
            .notebook
            .as_ref()
            .map(|notebook| notebook.root.clone())
    }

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

    pub(super) fn set_tasks_toggle_active(&self, active: bool) {
        self.state.borrow_mut().transient.updating_tasks_toggle = true;
        self.tasks_toggle.set_active(active);
        self.state.borrow_mut().transient.updating_tasks_toggle = false;
    }

    pub(super) fn show_folder_content(&self, section: &Path) {
        let (has_note_open, showing_tasks, has_notes) = {
            let state = self.state.borrow();
            let has_notes = state
                .notebook
                .as_ref()
                .is_some_and(|notebook| section_has_notes(&notebook.sections, section));
            (
                state.selected_note.is_some(),
                state.showing_tasks,
                has_notes,
            )
        };
        if has_note_open || showing_tasks {
            return;
        }
        let page = if has_notes {
            "selection"
        } else {
            "folder-empty"
        };
        self.content_stack.set_visible_child_name(page);
    }

    pub(super) fn refresh_empty_state(&self) {
        let (has_selection, has_notes, subtitle) = {
            let state = self.state.borrow();
            let has_notes = state.notebook.as_ref().is_some_and(Notebook::has_notes);
            let subtitle = state
                .notebook
                .as_ref()
                .and_then(|notebook| notebook.root.file_name())
                .map_or_else(String::new, |name| name.to_string_lossy().into_owned());
            (state.selected_note.is_some(), has_notes, subtitle)
        };
        if has_selection {
            return;
        }
        self.window_title.set_subtitle(&subtitle);
        let page = if has_notes {
            "selection"
        } else {
            "empty-notebook"
        };
        self.content_stack.set_visible_child_name(page);
    }

    pub(super) fn open_relative_note(&self, relative: &Path) -> bool {
        let Some(root) = self.notebook_root() else {
            return false;
        };
        self.open_note(&root.join(relative));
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

    fn show_toast(&self, title: &str) {
        self.toast_overlay.add_toast(adw::Toast::new(title));
    }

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

fn find_section<'a>(sections: &'a [Section], path: &Path) -> Option<&'a Section> {
    for section in sections {
        if section.relative_path == path {
            return Some(section);
        }
        if let Some(found) = find_section(&section.sections, path) {
            return Some(found);
        }
    }
    None
}

fn section_has_notes(sections: &[Section], path: &Path) -> bool {
    find_section(sections, path).is_some_and(Section::has_notes)
}

fn set_accessible_label(widget: &impl IsA<gtk::Accessible>, label: &str) {
    widget.update_property(&[gtk::accessible::Property::Label(label)]);
}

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
    use super::{NOTE_MENU_ITEMS, coordinate_to_i32, is_context_menu_key};
    use gtk4 as gtk;

    #[test]
    fn note_menu_items_keep_labels_order_and_actions() {
        assert_eq!(
            NOTE_MENU_ITEMS,
            [
                ("_Rename…", "rename-note"),
                ("_Move…", "move-note"),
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
