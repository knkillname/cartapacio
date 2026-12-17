use super::connections::{coordinate_to_i32, is_context_menu_key};
use super::plugins::tasks_explorer::{should_hide_tasks_view, tasks_toggle_available};
use super::shell::prepare_sidebar_expansion;
use super::sidebar::SidebarExpansion;
use super::{
    CONTENT_MAX_WIDTH, MAIN_MENU_ABOUT_ITEMS, MAIN_MENU_PREFERENCES_ITEMS, NOTE_MENU_ITEMS,
    SidebarView, ViewMode, buffer_is_modified, current_local_month, main_menu_items,
    notebook_settings_action_enabled, page_menu_available, toc_panel_visible, toc_toggle_available,
};
use cartapacio::notebook::{Notebook, Page};
use cartapacio::theme::{
    READ_HORIZONTAL_MARGIN, READ_MEASURE_WIDTH, READ_VERTICAL_MARGIN, ReadTypography,
};
use chrono::Datelike;
use gtk4 as gtk;
use std::path::{Path, PathBuf};

#[test]
fn read_view_uses_narrower_measure_and_generous_margins_than_edit_content() {
    const { assert!(READ_MEASURE_WIDTH < CONTENT_MAX_WIDTH) };
    let tokens = ReadTypography::new(16.0);
    assert_eq!(tokens.measure(), READ_MEASURE_WIDTH);
    assert!((24..=32).contains(&READ_HORIZONTAL_MARGIN));
    assert!((32..=40).contains(&READ_VERTICAL_MARGIN));
}

#[test]
fn view_mode_maps_to_page_stack_child() {
    assert_eq!(ViewMode::Read.stack_child(), "read");
    assert_eq!(ViewMode::Edit.stack_child(), "edit");
}

#[test]
fn page_menu_is_available_only_for_open_page_in_note_view() {
    assert!(page_menu_available(true, false));
    assert!(!page_menu_available(false, false));
    assert!(!page_menu_available(true, true));
    assert!(!page_menu_available(false, true));
}

#[test]
fn toc_toggle_and_side_panel_follow_read_mode_entries_and_user_state() {
    assert!(toc_toggle_available(true, false, ViewMode::Read, true));
    assert!(!toc_toggle_available(true, false, ViewMode::Edit, true));
    assert!(!toc_toggle_available(true, false, ViewMode::Read, false));
    assert!(!toc_toggle_available(true, true, ViewMode::Read, true));
    assert!(!toc_toggle_available(false, false, ViewMode::Read, true));

    assert!(toc_panel_visible(true, true));
    assert!(!toc_panel_visible(true, false));
    assert!(!toc_panel_visible(false, true));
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
fn main_menu_items_keep_required_order_and_actions() {
    assert_eq!(
        main_menu_items(true),
        vec![
            ("_Open Notebook…", "win.open-notebook"),
            ("_New Notebook…", "win.new-notebook"),
            ("_Today's Journal", "win.today-journal"),
            ("_Journal for Date…", "win.journal-date"),
            ("_Notebook Settings…", "win.notebook-settings"),
        ]
    );
    assert_eq!(
        main_menu_items(false),
        vec![
            ("_Open Notebook…", "win.open-notebook"),
            ("_New Notebook…", "win.new-notebook"),
            ("_Notebook Settings…", "win.notebook-settings"),
        ]
    );
    assert_eq!(
        MAIN_MENU_PREFERENCES_ITEMS,
        [("_Preferences", "win.preferences")]
    );
    assert_eq!(MAIN_MENU_ABOUT_ITEMS, [("_About Cartapacio", "win.about")]);
}

#[test]
fn sidebar_view_maps_to_sidebar_stack_child() {
    assert_eq!(SidebarView::default(), SidebarView::Tree);
    assert_eq!(SidebarView::Tree.stack_name(), "tree");
    assert_eq!(SidebarView::Journal.stack_name(), "journal");
}

#[test]
fn current_local_month_starts_on_day_one() {
    let month = current_local_month();
    assert_eq!(month.day(), 1);
}

#[test]
fn notebook_settings_action_is_enabled_only_with_an_active_notebook() {
    assert!(!notebook_settings_action_enabled(false));
    assert!(notebook_settings_action_enabled(true));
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

fn page(name: &str, base: &str, subpages: Vec<Page>) -> Page {
    Page {
        name: name.to_owned(),
        base_path: PathBuf::from(base),
        has_content_file: true,
        subpages,
    }
}

#[test]
fn sidebar_expansion_refresh_retains_existing_branches_and_prunes_stale_paths() {
    let notebook = Notebook {
        root: PathBuf::from("/tmp/notebook"),
        pages: vec![
            page(
                "Projects",
                "Projects",
                vec![page("Plan", "Projects/Plan", Vec::new())],
            ),
            page("Archive", "Archive", Vec::new()),
        ],
    };
    let mut expansion = SidebarExpansion::default();
    expansion.toggle(Path::new("Projects"));
    expansion.toggle(Path::new("Projects/Plan"));
    expansion.toggle(Path::new("Projects/Gone"));
    expansion.toggle(Path::new("Archive"));

    let retained = prepare_sidebar_expansion(&mut expansion, Some(&notebook));

    assert!(retained.is_collapsed(Path::new("Projects")));
    assert!(retained.is_collapsed(Path::new("Projects/Plan")));
    assert!(retained.is_collapsed(Path::new("Archive")));
    assert!(!retained.is_collapsed(Path::new("Projects/Gone")));
    assert_eq!(retained, expansion);
}

#[test]
fn sidebar_expansion_resets_when_notebook_refresh_has_no_open_notebook() {
    let mut expansion = SidebarExpansion::default();
    expansion.toggle(Path::new("Projects"));

    let reset = prepare_sidebar_expansion(&mut expansion, None);

    assert_eq!(reset, SidebarExpansion::default());
    assert_eq!(expansion, SidebarExpansion::default());
}

#[test]
fn tasks_explorer_plugin_gates_toggle_and_active_view() {
    assert!(tasks_toggle_available(true, true));
    assert!(!tasks_toggle_available(false, true));
    assert!(!tasks_toggle_available(true, false));

    assert!(should_hide_tasks_view(true, false));
    assert!(!should_hide_tasks_view(true, true));
    assert!(!should_hide_tasks_view(false, false));
    assert!(!should_hide_tasks_view(false, true));
}
