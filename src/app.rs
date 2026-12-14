use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;

use adw::prelude::*;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::notebook::{Notebook, scan_notebook};
use cartapacio::state::AppState;

mod sidebar;

use sidebar::rebuild_sidebar;

const APP_ID: &str = "io.github.cartapacio.Cartapacio";
const CONTENT_MAX_WIDTH: i32 = 720;
const COMPACT_BREAKPOINT: &str = "max-width: 720sp";
const MIN_SIDEBAR_WIDTH: f64 = 200.0;
const MAX_SIDEBAR_WIDTH: f64 = 300.0;
const ILLUSTRATION_BYTES: &[u8] = include_bytes!("../assets/notebook-illustration.svg");

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FolderPurpose {
    Open,
    New,
}

struct ShellState {
    notebook: Option<Notebook>,
    state_path: Option<PathBuf>,
    normal_width: i32,
    normal_height: i32,
}

struct ShellUi {
    window: adw::ApplicationWindow,
    toast_overlay: adw::ToastOverlay,
    sidebar_list: gtk::ListBox,
    content_stack: gtk::Stack,
    window_title: adw::WindowTitle,
    state: Rc<RefCell<ShellState>>,
}

pub fn build_ui(app: &adw::Application) {
    let state_path = AppState::path();
    let loaded_state = state_path
        .as_deref()
        .map_or_else(AppState::default, AppState::load);

    app.set_accels_for_action("win.open-notebook", &["<Control>o"]);

    let window = adw::ApplicationWindow::builder()
        .application(app)
        .title("Cartapacio")
        .default_width(loaded_state.window_width)
        .default_height(loaded_state.window_height)
        .build();

    let sidebar_list = build_sidebar_list();
    let menu_button = build_main_menu_button();
    let sidebar_page = build_sidebar_page(&sidebar_list, &menu_button);

    let (content_stack, window_title) = build_content_stack();
    let content_page = build_content_page(&content_stack, &window_title);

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

    let ui = Rc::new(ShellUi {
        window: window.clone(),
        toast_overlay,
        sidebar_list,
        content_stack,
        window_title,
        state: Rc::new(RefCell::new(ShellState {
            notebook: None,
            state_path,
            normal_width: loaded_state.window_width,
            normal_height: loaded_state.window_height,
        })),
    });

    install_actions(&window, &ui);

    let ui_close = Rc::clone(&ui);
    window.connect_close_request(move |_| {
        ui_close.save_state();
        glib::Propagation::Proceed
    });

    if loaded_state.maximized {
        window.set_maximized(true);
    }
    window.present();

    if let Some(last_notebook) = loaded_state.last_notebook {
        ui.restore_last_notebook(&last_notebook);
    }
}

fn build_sidebar_list() -> gtk::ListBox {
    let list = gtk::ListBox::new();
    list.set_selection_mode(gtk::SelectionMode::None);
    list.add_css_class("navigation-sidebar");
    list
}

fn build_main_menu_button() -> gtk::MenuButton {
    let menu = gio::Menu::new();
    menu.append(Some("_Open Notebook…"), Some("win.open-notebook"));
    menu.append(Some("_New Notebook…"), Some("win.new-notebook"));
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

fn build_content_stack() -> (gtk::Stack, adw::WindowTitle) {
    let stack = gtk::Stack::new();
    stack.set_hexpand(true);
    stack.set_vexpand(true);
    stack.add_named(&build_no_notebook_page(), Some("no-notebook"));
    stack.add_named(&build_empty_notebook_page(), Some("empty-notebook"));
    stack.add_named(&build_selection_page(), Some("selection"));
    stack.set_visible_child_name("no-notebook");

    let window_title = adw::WindowTitle::new("Cartapacio", "");
    (stack, window_title)
}

fn build_content_page(stack: &gtk::Stack, window_title: &adw::WindowTitle) -> adw::NavigationPage {
    let open_button = gtk::Button::builder()
        .icon_name("document-open-symbolic")
        .tooltip_text("Open Notebook…")
        .build();
    open_button.set_action_name(Some("win.open-notebook"));
    set_accessible_label(&open_button, "Open Notebook…");

    let header = adw::HeaderBar::new();
    header.pack_start(&open_button);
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

fn load_illustration() -> Option<gtk::gdk::Texture> {
    let bytes = glib::Bytes::from_static(ILLUSTRATION_BYTES);
    gtk::gdk::Texture::from_bytes(&bytes).ok()
}

fn install_actions(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>) {
    let open_action = gio::SimpleAction::new("open-notebook", None);
    let ui_open = Rc::clone(ui);
    open_action.connect_activate(move |_, _| ui_open.prompt_folder(FolderPurpose::Open));
    window.add_action(&open_action);

    let new_action = gio::SimpleAction::new("new-notebook", None);
    let ui_new = Rc::clone(ui);
    new_action.connect_activate(move |_, _| ui_new.prompt_folder(FolderPurpose::New));
    window.add_action(&new_action);

    let about_action = gio::SimpleAction::new("about", None);
    let ui_about = Rc::clone(ui);
    about_action.connect_activate(move |_, _| ui_about.show_about());
    window.add_action(&about_action);
}

impl ShellUi {
    fn prompt_folder(self: &Rc<Self>, purpose: FolderPurpose) {
        let dialog = gtk::FileDialog::builder()
            .title(match purpose {
                FolderPurpose::Open => "Open Notebook",
                FolderPurpose::New => "New Notebook",
            })
            .accept_label(match purpose {
                FolderPurpose::Open => "Open",
                FolderPurpose::New => "Select",
            })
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

    fn open_selected_folder(&self, path: &std::path::Path, purpose: FolderPurpose) {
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

    fn restore_last_notebook(&self, path: &std::path::Path) {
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
        rebuild_sidebar(&self.sidebar_list, &notebook);
        let page = if notebook.has_notes() {
            "selection"
        } else {
            "empty-notebook"
        };
        self.content_stack.set_visible_child_name(page);
        self.state.borrow_mut().notebook = Some(notebook);
        self.save_state();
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
