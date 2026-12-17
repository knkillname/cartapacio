//! Widget construction for the Cartapacio shell.
//!
//! Builds the sidebar, header actions, content stack, status pages, and page
//! surfaces without connecting callbacks; [`super::build_ui`] owns wiring.

use std::cell::Cell;
use std::rc::Rc;

use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use cartapacio::i18n::t;
use cartapacio::theme::READ_MEASURE_WIDTH;

use super::code_background::new_code_background_view;
use super::mnemonics::mnemonic_label;
use super::plugins::journal::calendar::{JournalCalendarWidgets, build_journal_calendar};
use super::plugins::tasks_explorer::build_tasks_page;
use super::read_view::ReadLayout;
use super::style::apply_read_view_defaults;
use super::toc_panel::{TocPanel, build_toc_panel};
use super::{
    CONTENT_MAX_WIDTH, ContentWidgets, HeaderActions, HeaderSeparators, ILLUSTRATION_BYTES,
    MAIN_MENU_ABOUT_ITEMS, MAIN_MENU_PREFERENCES_ITEMS, NOTE_MENU_ITEMS, action_button,
    main_menu_items, menu_label, set_accessible_label, toc_toggle_tooltip,
};

/// Builds the shared Rename/Move/Delete menu for the header bar or a context popover.
fn build_note_menu(action_prefix: &str) -> gio::Menu {
    let menu = gio::Menu::new();
    for (label, action) in NOTE_MENU_ITEMS {
        menu.append(
            Some(&menu_label(label)),
            Some(&format!("{action_prefix}{action}")),
        );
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

/// Appends label/action pairs to a menu section in defined order.
fn append_menu_items(menu: &gio::Menu, items: &[(&'static str, &'static str)]) {
    for (label, action) in items {
        menu.append(Some(&menu_label(label)), Some(action));
    }
}

/// Builds the primary menu model with journal items gated by plugin state.
pub(super) fn build_main_menu_model(journal_enabled: bool) -> gio::Menu {
    let menu = gio::Menu::new();
    let main_section = gio::Menu::new();
    append_menu_items(&main_section, &main_menu_items(journal_enabled));
    let preferences_section = gio::Menu::new();
    append_menu_items(&preferences_section, &MAIN_MENU_PREFERENCES_ITEMS);
    let about_section = gio::Menu::new();
    append_menu_items(&about_section, &MAIN_MENU_ABOUT_ITEMS);
    menu.append_section(None, &main_section);
    menu.append_section(None, &preferences_section);
    menu.append_section(None, &about_section);
    menu
}

pub(super) fn build_main_menu_button(journal_enabled: bool) -> gtk::MenuButton {
    let menu = build_main_menu_model(journal_enabled);
    let button = gtk::MenuButton::builder()
        .icon_name("open-menu-symbolic")
        .menu_model(&menu)
        .primary(true)
        .tooltip_text(t("Main Menu"))
        .build();
    set_accessible_label(&button, &t("Main Menu"));
    button
}

/// Sidebar navigation page plus the page-tree/journal calendar stack and toggle.
pub(super) struct SidebarWidgets {
    /// Navigation page inserted into the main split view.
    pub(super) page: adw::NavigationPage,
    /// Stack switching between the page tree and journal calendar.
    pub(super) stack: gtk::Stack,
    /// Header toggle exposing the journal calendar view.
    pub(super) journal_toggle: gtk::ToggleButton,
    /// Calendar widgets displayed in the journal stack page.
    pub(super) calendar: JournalCalendarWidgets,
}

pub(super) fn build_sidebar_page(
    list: &gtk::ListBox,
    menu_button: &gtk::MenuButton,
) -> SidebarWidgets {
    let tree_scrolled = gtk::ScrolledWindow::new();
    tree_scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    tree_scrolled.set_vexpand(true);
    tree_scrolled.set_hexpand(true);
    tree_scrolled.set_child(Some(list));

    let calendar = build_journal_calendar();
    let journal_scrolled = gtk::ScrolledWindow::new();
    journal_scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    journal_scrolled.set_vexpand(true);
    journal_scrolled.set_hexpand(true);
    journal_scrolled.set_child(Some(&calendar.root));

    let stack = gtk::Stack::new();
    stack.set_vexpand(true);
    stack.set_hexpand(true);
    stack.add_named(&tree_scrolled, Some("tree"));
    stack.add_named(&journal_scrolled, Some("journal"));
    stack.set_visible_child_name("tree");

    let journal_toggle = gtk::ToggleButton::new();
    journal_toggle.set_icon_name("x-office-calendar-symbolic");
    journal_toggle.set_tooltip_text(Some(&t("Journal Calendar")));
    set_accessible_label(&journal_toggle, &t("Journal Calendar"));
    journal_toggle.set_visible(false);

    let header = adw::HeaderBar::new();
    header.pack_start(&journal_toggle);
    header.pack_end(menu_button);

    let toolbar = adw::ToolbarView::new();
    toolbar.add_top_bar(&header);
    toolbar.set_content(Some(&stack));

    SidebarWidgets {
        page: adw::NavigationPage::new(&toolbar, &t("Notebooks")),
        stack,
        journal_toggle,
        calendar,
    }
}

pub(super) fn build_header_actions() -> HeaderActions {
    let edit_content = adw::ButtonContent::builder()
        .icon_name("document-edit-symbolic")
        .label(mnemonic_label(&t("Edit"), Some('E')))
        .use_underline(true)
        .build();
    let edit_button = gtk::Button::new();
    edit_button.set_child(Some(&edit_content));
    edit_button.set_action_name(Some("win.edit-page"));
    edit_button.set_tooltip_text(Some(&t("Edit Markdown")));
    set_accessible_label(&edit_button, &t("Edit Page"));
    edit_button.set_visible(false);

    let new_note_button = gtk::Button::from_icon_name("document-new-symbolic");
    new_note_button.set_action_name(Some("win.new-note"));
    new_note_button.set_tooltip_text(Some(&t("New Page")));
    set_accessible_label(&new_note_button, &t("New Page"));
    new_note_button.set_visible(false);

    let note_menu = build_note_menu("win.");
    let note_menu_button = gtk::MenuButton::builder()
        .icon_name("open-menu-symbolic")
        .menu_model(&note_menu)
        .tooltip_text(t("Page Menu"))
        .build();
    set_accessible_label(&note_menu_button, &t("Page Menu"));
    note_menu_button.set_visible(false);

    let back_button = gtk::Button::from_icon_name("go-previous-symbolic");
    back_button.set_action_name(Some("win.go-back"));
    back_button.set_tooltip_text(Some(&t("Back")));
    set_accessible_label(&back_button, &t("Back"));
    back_button.set_visible(false);

    let forward_button = gtk::Button::from_icon_name("go-next-symbolic");
    forward_button.set_action_name(Some("win.go-forward"));
    forward_button.set_tooltip_text(Some(&t("Forward")));
    set_accessible_label(&forward_button, &t("Forward"));
    forward_button.set_visible(false);

    let tasks_toggle = gtk::ToggleButton::new();
    tasks_toggle.set_icon_name("checkbox-checked-symbolic");
    tasks_toggle.set_tooltip_text(Some(&t("Tasks")));
    set_accessible_label(&tasks_toggle, &t("Tasks"));
    tasks_toggle.set_visible(false);

    let toc_toggle = gtk::ToggleButton::new();
    toc_toggle.set_icon_name("view-list-symbolic");
    toc_toggle.set_tooltip_text(Some(&toc_toggle_tooltip()));
    set_accessible_label(&toc_toggle, &t("Table of Contents"));
    toc_toggle.set_visible(false);

    let resources_toggle = gtk::ToggleButton::new();
    resources_toggle.set_icon_name("folder-symbolic");
    resources_toggle.set_tooltip_text(Some(&t("Resources")));
    set_accessible_label(&resources_toggle, &t("Resources"));
    resources_toggle.set_visible(false);

    HeaderActions {
        edit: edit_button,
        edit_content,
        new_note: new_note_button,
        note_menu: note_menu_button,
        back: back_button,
        forward: forward_button,
        tasks: tasks_toggle,
        toc: toc_toggle,
        resources: resources_toggle,
        separators: build_header_separators(),
    }
}

/// Builds hidden header separators that group contextual controls without orphans.
fn build_header_separators() -> HeaderSeparators {
    HeaderSeparators {
        navigation_creation: build_header_separator(),
        creation_page: build_header_separator(),
        page_view: build_header_separator(),
        view_mode: build_header_separator(),
    }
}

/// Builds one presentational header bar spacer separator for grouping controls.
fn build_header_separator() -> gtk::Separator {
    let separator = gtk::Separator::new(gtk::Orientation::Vertical);
    separator.add_css_class("spacer");
    separator.set_accessible_role(gtk::AccessibleRole::Presentation);
    separator.set_visible(false);
    separator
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
    let read_layout = ReadLayout::default();
    let (editor_stack, read_surface) = build_editor_stack(&editor_view, &read_view, &read_layout);
    let note_title_entry = build_note_title_entry();
    let title_error_label = build_title_error_label();
    let save_banner = build_save_banner();
    let note_page = build_note_page(
        &save_banner,
        &note_title_entry,
        &title_error_label,
        &editor_stack,
    );
    stack.add_named(&note_page, Some("note"));
    let tasks = build_tasks_page();
    stack.add_named(&tasks.stack, Some("tasks"));
    let resources = super::resources::build_resources_page();
    stack.add_named(&resources.root, Some("resources"));
    stack.set_visible_child_name("no-notebook");

    let window_title = adw::WindowTitle::new("Cartapacio", "");
    ContentWidgets {
        stack,
        window_title,
        note_error_page,
        editor_stack,
        editor_view,
        read_view,
        read_surface,
        read_layout,
        note_title_entry,
        title_error_label,
        save_banner,
        tasks_stack: tasks.stack,
        tasks_list_view: tasks.list_view,
        resources,
    }
}

fn build_editor_view() -> gtk::TextView {
    let view = new_code_background_view();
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
    let view = new_code_background_view();
    view.set_wrap_mode(gtk::WrapMode::WordChar);
    view.set_editable(false);
    view.set_cursor_visible(true);
    apply_read_view_defaults(&view);
    view.set_hexpand(true);
    view.set_vexpand(true);
    view.set_can_focus(true);
    set_accessible_label(&view, &t("Page content"));
    view
}

fn build_editor_stack(
    editor_view: &gtk::TextView,
    read_view: &gtk::TextView,
    read_layout: &ReadLayout,
) -> (gtk::Stack, gtk::ScrolledWindow) {
    let editor_scroll = gtk::ScrolledWindow::new();
    editor_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    editor_scroll.set_vexpand(true);
    editor_scroll.set_hexpand(true);
    editor_scroll.set_child(Some(editor_view));

    // ClampScrollable lets the ScrolledWindow use the TextView's own
    // adjustments; a plain Clamp wraps the text in a giant viewport whose
    // focus scrolling jumps to the top on the first content click.
    let read_clamp = adw::ClampScrollable::new();
    read_clamp.set_maximum_size(READ_MEASURE_WIDTH);
    read_clamp.set_tightening_threshold(480);
    read_clamp.set_hexpand(true);
    read_clamp.set_child(Some(read_view));

    let read_scroll = gtk::ScrolledWindow::new();
    read_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    read_scroll.set_vexpand(true);
    read_scroll.set_hexpand(true);
    read_scroll.set_child(Some(&read_clamp));
    let layout_for_map = read_layout.clone();
    let surface_connected = Rc::new(Cell::new(false));
    read_scroll.connect_map(move |scroll| {
        let layout = layout_for_map.clone();
        let scroll_width = scroll.clone();
        glib::idle_add_local_once(move || {
            layout.update(scroll_width.width());
        });
        if surface_connected.replace(true) {
            return;
        }
        if let Some(surface) = scroll.native().and_then(|native| native.surface()) {
            let layout = layout_for_map.clone();
            let scroll_width = scroll.clone();
            surface.connect_layout(move |_, _, _| {
                let layout = layout.clone();
                let scroll_width = scroll_width.clone();
                glib::idle_add_local_once(move || {
                    layout.update(scroll_width.width());
                });
            });
        }
    });

    let stack = gtk::Stack::new();
    stack.set_vexpand(true);
    stack.set_hexpand(true);
    stack.add_named(&editor_scroll, Some("edit"));
    stack.add_named(&read_scroll, Some("read"));
    stack.set_visible_child_name("read");
    (stack, read_scroll)
}

fn build_note_title_entry() -> gtk::Entry {
    let entry = gtk::Entry::new();
    entry.set_hexpand(true);
    entry.set_placeholder_text(Some(&t("Page Title")));
    entry.add_css_class("title-2");
    entry.set_margin_start(12);
    entry.set_margin_end(12);
    entry.set_margin_top(18);
    entry.set_margin_bottom(6);
    set_accessible_label(&entry, &t("Page title"));
    entry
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
    let banner = adw::Banner::new(&t("Changes couldn’t be saved"));
    banner.set_button_label(Some(&t("Retry")));
    banner.set_revealed(false);
    banner
}

fn build_note_page(
    save_banner: &adw::Banner,
    title_entry: &gtk::Entry,
    title_error_label: &gtk::Label,
    editor_stack: &gtk::Stack,
) -> gtk::Box {
    let container = gtk::Box::new(gtk::Orientation::Vertical, 0);
    container.set_hexpand(true);
    container.set_vexpand(true);
    container.append(save_banner);
    container.append(title_entry);
    container.append(title_error_label);
    container.append(editor_stack);
    container
}

fn build_note_error_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_icon_name(Some("dialog-error-symbolic"));
    page.set_title(&t("Couldn’t open page"));
    page
}

/// Page navigation shell plus its right-hand table-of-contents split view.
pub(super) struct ContentPage {
    /// Navigation page inserted into the main split view.
    pub(super) page: adw::NavigationPage,
    /// Split view exposing the right-hand contents side panel.
    pub(super) toc_split: adw::OverlaySplitView,
    /// Contents panel widgets updated from capability side-panel contributions.
    pub(super) toc_panel: TocPanel,
}

pub(super) fn build_content_page(
    stack: &gtk::Stack,
    window_title: &adw::WindowTitle,
    actions: &HeaderActions,
) -> ContentPage {
    let header = adw::HeaderBar::new();
    header.pack_start(&actions.back);
    header.pack_start(&actions.forward);
    header.pack_start(&actions.separators.navigation_creation);
    header.pack_start(&actions.new_note);
    header.pack_start(&actions.separators.creation_page);
    header.pack_end(&actions.note_menu);
    header.pack_end(&actions.separators.page_view);
    header.pack_end(&actions.tasks);
    header.pack_end(&actions.toc);
    header.pack_end(&actions.resources);
    header.pack_end(&actions.separators.view_mode);
    header.pack_end(&actions.edit);
    header.set_title_widget(Some(window_title));

    let clamp = adw::Clamp::new();
    clamp.set_maximum_size(CONTENT_MAX_WIDTH);
    clamp.set_tightening_threshold(480);
    clamp.set_child(Some(stack));

    let toc_panel = build_toc_panel();
    let toc_split = adw::OverlaySplitView::new();
    toc_split.set_sidebar_position(gtk::PackType::End);
    toc_split.set_pin_sidebar(true);
    toc_split.set_show_sidebar(false);
    toc_split.set_min_sidebar_width(220.0);
    toc_split.set_max_sidebar_width(300.0);
    toc_split.set_content(Some(&clamp));
    toc_split.set_sidebar(Some(&toc_panel.root));

    let toolbar = adw::ToolbarView::new();
    toolbar.add_top_bar(&header);
    toolbar.set_content(Some(&toc_split));

    ContentPage {
        page: adw::NavigationPage::new(&toolbar, "Cartapacio"),
        toc_split,
        toc_panel,
    }
}

fn build_no_notebook_page() -> adw::StatusPage {
    let page = adw::StatusPage::new();
    page.set_title(&t("No Notebook Open"));
    page.set_description(Some(&t(
        "Open an existing notebook folder or create a new one to start writing pages",
    )));

    if let Some(texture) = load_illustration() {
        page.set_paintable(Some(&texture));
    } else {
        page.set_icon_name(Some("folder-symbolic"));
    }

    let open_label = t("Open Notebook…");
    let new_label = t("New Notebook…");
    let open_button = action_button(&open_label, Some('O'), "win.open-notebook", true);
    let new_button = action_button(&new_label, Some('N'), "win.new-notebook", false);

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
    page.set_title(&t("No Pages"));
    page.set_description(Some(&t("Create a page to start writing in this notebook")));
    let new_label = t("New Page");
    let new_button = action_button(&new_label, Some('P'), "win.new-note", true);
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
    page.set_title(&t("Select a Page"));
    page.set_description(Some(&t("Choose a page from the sidebar")));
    page
}

fn load_illustration() -> Option<gtk::gdk::Texture> {
    let bytes = glib::Bytes::from_static(ILLUSTRATION_BYTES);
    gtk::gdk::Texture::from_bytes(&bytes).ok()
}
