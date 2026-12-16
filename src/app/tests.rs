use std::path::Path;

use super::connections::{coordinate_to_i32, is_context_menu_key};
use super::tasks_ui::{should_hide_tasks_view, tasks_toggle_available};
use super::{NOTE_MENU_ITEMS, ViewMode, buffer_is_modified, resolved_display_title};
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
