//! Widget construction for the Cartapacio shell.
//!
//! Builds the sidebar, header actions, content stack, status pages, and page
//! surfaces without connecting callbacks; [`super::build_ui`] owns wiring.

use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use super::tasks_ui::build_tasks_page;
use super::{
    CONTENT_MAX_WIDTH, ContentWidgets, HeaderActions, ILLUSTRATION_BYTES, NOTE_MENU_ITEMS,
    action_button, set_accessible_label,
};

/// Builds the shared Rename/Move/Delete menu for the header bar or a context popover.
fn build_note_menu(action_prefix: &str) -> gio::Menu {
    let menu = gio::Menu::new();
    for (label, action) in NOTE_MENU_ITEMS {
        menu.append(Some(label), Some(&format!("{action_prefix}{action}")));
    }
    menu
}

pub(super) fn build_sidebar_list() -> gtk::ListBox {
    let list = gtk::ListBox::new();
    list.set_selection_mode(gtk::SelectionMode::Single);
    list.set_activate_on_single_click(true);
    list.add_css_class("navigation-sidebar");
    list
}

pub(super) fn build_main_menu_button() -> gtk::MenuButton {
    let menu = gio::Menu::new();
    let main_section = gio::Menu::new();
    main_section.append(Some("_Open Notebook…"), Some("win.open-notebook"));
    main_section.append(Some("_New Notebook…"), Some("win.new-notebook"));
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

pub(super) fn build_sidebar_page(
    list: &gtk::ListBox,
    menu_button: &gtk::MenuButton,
) -> adw::NavigationPage {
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

pub(super) fn build_header_actions() -> HeaderActions {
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
    new_note_button.set_tooltip_text(Some("New Page"));
    set_accessible_label(&new_note_button, "New Page");

    let note_menu = build_note_menu("win.");
    let note_menu_button = gtk::MenuButton::builder()
        .icon_name("open-menu-symbolic")
        .menu_model(&note_menu)
        .tooltip_text("Page Menu")
        .build();
    set_accessible_label(&note_menu_button, "Page Menu");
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
    tasks_toggle.set_visible(false);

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

pub(super) fn build_content_stack() -> ContentWidgets {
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
    page.set_title("Couldn't open page");
    page
}

pub(super) fn build_content_page(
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
        "Open an existing notebook folder or create a new one to start writing pages",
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
    page.set_description(Some("Create a page to start writing in this notebook"));
    let new_button = action_button("New Page", "win.new-note", true);
    let actions = gtk::Box::new(gtk::Orientation::Horizontal, 12);
    actions.set_halign(gtk::Align::Center);
    actions.set_margin_top(12);
    actions.append(&new_button);
    page.set_child(Some(&actions));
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
