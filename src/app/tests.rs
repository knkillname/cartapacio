use super::connections::{coordinate_to_i32, is_context_menu_key};
use super::manage::{PAGE_CONTEXT_MENU_ITEMS, inline_message};
use super::pages::{
    config_error_message, draft_relative_path_is_safe, missing_link_draft_title,
    pending_draft_title,
};
use super::plugins::tasks_explorer::{should_hide_tasks_view, tasks_toggle_available};
use super::shell::note_error_message;
use super::shell::prepare_sidebar_expansion;
use super::sidebar::SidebarExpansion;
use super::{
    CONTENT_MAX_WIDTH, HeaderGroups, MAIN_MENU_ABOUT_ITEMS, MAIN_MENU_PREFERENCES_ITEMS,
    NOTE_MENU_ITEMS, SIDEBAR_COMPACT_MAX_SP, SidebarView, TOC_OVERLAY_MAX_SP, TocPanelState,
    ViewMode, buffer_is_modified, build_shell_state, current_local_month, main_menu_items,
    notebook_settings_action_enabled, page_menu_available, resources_toggle_available,
    toc_panel_visible, toc_toggle_available, toc_toggle_tooltip,
};
use std::io;

use cartapacio::capabilities::RequestedPreferences;
use cartapacio::document::note::NoteError;
use cartapacio::notebook::config::{NotebookConfig, NotebookConfigError};
use cartapacio::notebook::settings::NotebookSettings;
use cartapacio::notebook::{NoteManagementError, Notebook, Page, PathProblem};
use cartapacio::storage::preferences::{AppPreferences, PreferencesStore};
use cartapacio::storage::state::AppState;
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
    assert_eq!(ViewMode::Resources.stack_child(), "resources");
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
    assert!(!toc_toggle_available(
        true,
        false,
        ViewMode::Resources,
        true
    ));
    assert!(!toc_toggle_available(true, false, ViewMode::Read, false));
    assert!(!toc_toggle_available(true, true, ViewMode::Read, true));
    assert!(!toc_toggle_available(false, false, ViewMode::Read, true));

    assert!(toc_panel_visible(true, true));
    assert!(!toc_panel_visible(true, false));
    assert!(!toc_panel_visible(false, true));
}

#[test]
fn resources_toggle_visibility_matches_read_and_resources_modes() {
    assert!(resources_toggle_available(true, false, ViewMode::Read));
    assert!(resources_toggle_available(true, false, ViewMode::Resources));
    assert!(!resources_toggle_available(true, false, ViewMode::Edit));
    assert!(!resources_toggle_available(true, true, ViewMode::Read));
    assert!(!resources_toggle_available(true, true, ViewMode::Resources));
    assert!(!resources_toggle_available(false, false, ViewMode::Read));
    assert!(!resources_toggle_available(
        false,
        false,
        ViewMode::Resources
    ));
}

#[test]
fn persisted_toc_visibility_restores_initial_panel_state() {
    let settings =
        NotebookSettings::resolve(&RequestedPreferences::default(), &NotebookConfig::default());
    let hidden = build_shell_state(
        None,
        &AppState {
            toc_open: false,
            ..AppState::default()
        },
        PreferencesStore::with_path(None),
        AppPreferences::default(),
        settings.clone(),
    );
    assert_eq!(
        hidden.toc_state,
        TocPanelState {
            available: false,
            open: false,
        }
    );
    let visible = build_shell_state(
        None,
        &AppState::default(),
        PreferencesStore::with_path(None),
        AppPreferences::default(),
        settings,
    );
    assert_eq!(
        visible.toc_state,
        TocPanelState {
            available: false,
            open: true,
        }
    );
}

#[test]
fn transient_toc_hiding_preserves_stored_visibility() {
    let visible = TocPanelState::from_persisted(true);
    assert!(!toc_panel_visible(false, visible.open));
    assert!(visible.open);
    let hidden = TocPanelState::from_persisted(false);
    assert!(!toc_panel_visible(true, hidden.open));
    assert!(!hidden.open);

    // Resources mode hides the toggle transiently while stored open stays true.
    let resources_visible = toc_toggle_available(true, false, ViewMode::Resources, true);
    assert!(!resources_visible);
    assert!(!toc_panel_visible(resources_visible, visible.open));
    assert!(visible.open);
    let restored = toc_toggle_available(true, false, ViewMode::Read, true);
    assert!(toc_panel_visible(restored, visible.open));
}

#[test]
fn toc_toggle_tooltip_advertises_f9_without_changing_accessible_name() {
    assert_eq!(toc_toggle_tooltip(), "Table of Contents (F9)");
    assert!(toc_toggle_tooltip().contains("F9"));
}

#[test]
fn adaptive_breakpoints_overlay_contents_before_sidebar_collapses() {
    assert_eq!(SIDEBAR_COMPACT_MAX_SP, 720);
    assert_eq!(TOC_OVERLAY_MAX_SP, 900);
    const { assert!(TOC_OVERLAY_MAX_SP > SIDEBAR_COMPACT_MAX_SP) };
}

#[test]
fn header_separators_only_show_between_visible_adjacent_groups() {
    let placeholder = HeaderGroups::empty();
    assert!(!placeholder.between(HeaderGroups::NAVIGATION, HeaderGroups::CREATION));
    assert!(!placeholder.between(HeaderGroups::CREATION, HeaderGroups::PAGE));
    assert!(!placeholder.between(HeaderGroups::PAGE, HeaderGroups::VIEW));
    assert!(!placeholder.between(HeaderGroups::VIEW, HeaderGroups::MODE));

    let full = HeaderGroups::empty()
        .maybe(HeaderGroups::NAVIGATION, true)
        .maybe(HeaderGroups::CREATION, true)
        .maybe(HeaderGroups::PAGE, true)
        .maybe(HeaderGroups::VIEW, true)
        .maybe(HeaderGroups::MODE, true);
    assert!(full.between(HeaderGroups::NAVIGATION, HeaderGroups::CREATION));
    assert!(full.between(HeaderGroups::CREATION, HeaderGroups::PAGE));
    assert!(full.between(HeaderGroups::PAGE, HeaderGroups::VIEW));
    assert!(full.between(HeaderGroups::VIEW, HeaderGroups::MODE));

    let no_history = HeaderGroups::empty()
        .maybe(HeaderGroups::CREATION, true)
        .maybe(HeaderGroups::PAGE, true)
        .maybe(HeaderGroups::VIEW, true)
        .maybe(HeaderGroups::MODE, true);
    assert!(!no_history.between(HeaderGroups::NAVIGATION, HeaderGroups::CREATION));
    assert!(no_history.between(HeaderGroups::CREATION, HeaderGroups::PAGE));
    assert!(no_history.between(HeaderGroups::PAGE, HeaderGroups::VIEW));
    assert!(no_history.between(HeaderGroups::VIEW, HeaderGroups::MODE));

    let tasks_view = HeaderGroups::empty()
        .maybe(HeaderGroups::NAVIGATION, true)
        .maybe(HeaderGroups::CREATION, true)
        .maybe(HeaderGroups::VIEW, true);
    assert!(tasks_view.between(HeaderGroups::NAVIGATION, HeaderGroups::CREATION));
    assert!(!tasks_view.between(HeaderGroups::CREATION, HeaderGroups::PAGE));
    assert!(!tasks_view.between(HeaderGroups::PAGE, HeaderGroups::VIEW));
    assert!(!tasks_view.between(HeaderGroups::VIEW, HeaderGroups::MODE));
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
            ("_Today’s Journal", "win.today-journal"),
            ("_Journal for Date…", "win.journal-date"),
            ("Notebook _Settings", "win.notebook-settings"),
        ]
    );
    assert_eq!(
        main_menu_items(false),
        vec![
            ("_Open Notebook…", "win.open-notebook"),
            ("_New Notebook…", "win.new-notebook"),
            ("Notebook _Settings", "win.notebook-settings"),
        ]
    );
    assert_eq!(
        MAIN_MENU_PREFERENCES_ITEMS,
        [("_Preferences", "win.preferences")]
    );
    assert_eq!(MAIN_MENU_ABOUT_ITEMS, [("_About Cartapacio", "win.about")]);
}

/// Returns the first character marked with an underscore mnemonic prefix.
fn mnemonic_of(label: &str) -> Option<char> {
    let mut characters = label.chars();
    while let Some(character) = characters.next() {
        if character == '_' {
            return characters.next();
        }
    }
    None
}

/// Asserts every label has a unique access key within one menu.
fn assert_unique_menu_mnemonics(items: &[(&str, &str)]) {
    let mut mnemonics: Vec<char> = Vec::new();
    for (label, _) in items {
        let mnemonic =
            mnemonic_of(label).unwrap_or_else(|| panic!("menu item `{label}` has no access key"));
        assert!(
            !mnemonics
                .iter()
                .any(|&existing| existing.eq_ignore_ascii_case(&mnemonic)),
            "menu item `{label}` repeats access key `{mnemonic}`"
        );
        mnemonics.push(mnemonic);
    }
}

#[test]
fn menus_expose_unique_access_keys_and_required_labels() {
    let mut main_menu = main_menu_items(true);
    main_menu.extend(MAIN_MENU_PREFERENCES_ITEMS);
    main_menu.extend(MAIN_MENU_ABOUT_ITEMS);
    assert_unique_menu_mnemonics(&main_menu);
    assert_unique_menu_mnemonics(&NOTE_MENU_ITEMS);
    assert_unique_menu_mnemonics(&PAGE_CONTEXT_MENU_ITEMS);
    assert_eq!(mnemonic_of("Notebook _Settings"), Some('S'));
    assert!(
        main_menu
            .iter()
            .any(|(label, _)| label == &"_Today’s Journal")
    );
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

#[test]
fn draft_titles_follow_directory_or_link_label_fallback_rules() {
    assert_eq!(pending_draft_title(Path::new("Journal/2026/12")), "12");
    assert_eq!(
        missing_link_draft_title(Some("New idea"), Path::new("notes/new-idea.md")),
        "New idea"
    );
    assert_eq!(
        missing_link_draft_title(Some("   "), Path::new("notes/new-idea.md")),
        "new-idea"
    );
    assert_eq!(
        missing_link_draft_title(None, Path::new("new-idea.md")),
        "new-idea"
    );
}

#[test]
fn source_less_draft_paths_are_validated_before_opening() {
    assert!(draft_relative_path_is_safe(Path::new("new-idea.md")));
    assert!(draft_relative_path_is_safe(Path::new(
        "projects/new-idea.md"
    )));
    for invalid in [
        Path::new("../outside.md"),
        Path::new("/absolute/note.md"),
        Path::new(".hidden/note.md"),
        Path::new("notes/.hidden.md"),
        Path::new("notes.txt"),
        Path::new(""),
    ] {
        assert!(!draft_relative_path_is_safe(invalid), "{invalid:?}");
    }
}

#[test]
fn fatal_configuration_errors_map_to_complete_messages_without_raw_domain_reasons() {
    let read = NotebookConfigError::Read {
        path: PathBuf::from("/notebook/cartapacio.toml"),
        source: io::Error::other("permission denied"),
    };
    assert_eq!(
        config_error_message(&read),
        "Couldn’t read notebook configuration /notebook/cartapacio.toml: permission denied"
    );
    let invalid = NotebookConfigError::InvalidValue {
        key: "initial_page".to_owned(),
        reason: "raw internal parser reason".to_owned(),
    };
    let message = config_error_message(&invalid);
    assert_eq!(
        message,
        "Notebook configuration has an invalid value for `initial_page`"
    );
    assert!(!message.contains("raw internal parser reason"));
}

#[test]
fn page_inline_errors_map_typed_path_problems_and_io_failures_to_complete_messages() {
    let hidden = NoteManagementError::InvalidPath {
        problem: PathProblem::Hidden(PathBuf::from(".draft")),
    };
    assert_eq!(
        inline_message(&hidden),
        "A page name cannot contain hidden entries"
    );
    let symlink = NoteManagementError::InvalidPath {
        problem: PathProblem::Symlink(PathBuf::from("link/page.md")),
    };
    assert_eq!(
        inline_message(&symlink),
        "A page path cannot contain symbolic links"
    );
    let not_markdown = NoteManagementError::InvalidPath {
        problem: PathProblem::NotMarkdown(PathBuf::from("page.txt")),
    };
    assert_eq!(
        inline_message(&not_markdown),
        "A page must use the .md extension: page.txt"
    );
    let io_error = NoteManagementError::Io {
        path: PathBuf::from("page.md"),
        source: io::Error::other("disk full"),
    };
    assert_eq!(
        inline_message(&io_error),
        "Couldn’t write the page: disk full"
    );
    let note_write = NoteError::Write {
        path: PathBuf::from("page.md"),
        source: io::Error::other("disk full"),
    };
    assert_eq!(
        note_error_message(&note_write),
        "Couldn’t save page.md: disk full"
    );
}
