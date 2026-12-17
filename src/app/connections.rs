//! Window actions and input-controller wiring for the Cartapacio shell.
//!
//! Connects header actions, editor and sidebar events, title-entry editing,
//! sidebar context menus, link activation, close handling, and presentation
//! refreshes to shared shell state.

use std::path::Path;
use std::rc::Rc;

use adw::prelude::*;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::notebook::page_content_path;

use super::plugins::journal::connect_journal_ui;
use super::plugins::tasks_explorer::connect_tasks_ui;
use super::read_view::{link_at_iter, link_at_position, link_destination_at_position};
use super::sidebar::page_base_at;
use super::{FolderPurpose, HistoryDirection, ShellUi};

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
pub(super) fn connect_actions(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>) {
    add_action(window, ui, "open-notebook", |ui| {
        ui.request_prompt_folder(FolderPurpose::Open);
    });
    add_action(window, ui, "new-notebook", |ui| {
        ui.request_prompt_folder(FolderPurpose::New);
    });
    add_action(window, ui, "about", |ui| ui.show_about());
    add_action(window, ui, "preferences", ShellUi::show_preferences);
    let ui_notebook_settings = Rc::clone(ui);
    ui.notebook_settings_action
        .connect_activate(move |_, _| ui_notebook_settings.request_notebook_settings());
    window.add_action(&ui.notebook_settings_action);
    add_open_page_action(window, ui, "move-note", ShellUi::request_move_page);
    add_open_page_action(window, ui, "delete-note", ShellUi::request_delete_page);
    let ui_properties = Rc::clone(ui);
    ui.properties_action
        .connect_activate(move |_, _| ui_properties.request_properties());
    window.add_action(&ui.properties_action);
    let ui_toc = Rc::clone(ui);
    ui.toc_toggle
        .connect_toggled(move |toggle| ui_toc.on_toc_toggled(toggle.is_active()));
    let ui_toc_action = Rc::clone(ui);
    ui.toc_action
        .connect_activate(move |_, _| ui_toc_action.toggle_toc());
    window.add_action(&ui.toc_action);
    add_action(window, ui, "close-window", |ui| {
        ui.window.close();
    });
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
pub(super) fn connect_editor_and_sidebar(ui: &Rc<ShellUi>) {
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
    connect_editor_changes(ui);
    super::resources::connect_resources_ui(ui);
    connect_journal_ui(ui);
    connect_tasks_ui(ui);
}

/// Connects editor buffer restyling and capture-phase `Ctrl+Click` link activation.
fn connect_editor_changes(ui: &Rc<ShellUi>) {
    let ui_changed = Rc::clone(ui);
    ui.editor_view
        .buffer()
        .connect_changed(move |_| ui_changed.schedule_editor_restyle());
    let ui_activate = Rc::downgrade(ui);
    super::editor::links::install(&ui.editor_view, &ui.editor_session, move |destination| {
        if let Some(ui) = ui_activate.upgrade() {
            ui.activate_link(destination, None);
        }
    });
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
pub(super) fn coordinate_to_i32(value: f64) -> Option<i32> {
    value.round().to_string().parse().ok()
}

/// Matches the standard context-menu keys: Menu, `ContextMenu`, and Shift+F10.
pub(super) fn is_context_menu_key(key: gtk::gdk::Key, state: gtk::gdk::ModifierType) -> bool {
    matches!(key, gtk::gdk::Key::Menu | gtk::gdk::Key::ContextMenu)
        || (key == gtk::gdk::Key::F10 && state.contains(gtk::gdk::ModifierType::SHIFT_MASK))
}

/// Flushes pending edits on close and keeps the window open if saving fails.
pub(super) fn connect_close_request(window: &adw::ApplicationWindow, ui: &Rc<ShellUi>) {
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

/// Refreshes Read and Edit presentation after a system style change.
fn refresh_presentation(ui: &ShellUi) {
    ui.rerender_read_if_active();
    ui.refresh_editor_style_if_open();
}

/// Re-renders an active Read page and refreshes Edit-view source tags when
/// system style, contrast, fonts, text size, or scale change. Named color
/// themes still consume font, contrast, and scale updates, while Automatic
/// also follows system light/dark and accent changes.
pub(super) fn connect_presentation_changes(ui: &Rc<ShellUi>) {
    let style_manager = adw::StyleManager::default();
    let ui_dark = Rc::downgrade(ui);
    style_manager.connect_dark_notify(move |_| {
        if let Some(ui) = ui_dark.upgrade() {
            refresh_presentation(&ui);
        }
    });
    let ui_contrast = Rc::downgrade(ui);
    style_manager.connect_high_contrast_notify(move |_| {
        if let Some(ui) = ui_contrast.upgrade() {
            refresh_presentation(&ui);
        }
    });
    let ui_accent = Rc::downgrade(ui);
    style_manager.connect_accent_color_rgba_notify(move |_| {
        if let Some(ui) = ui_accent.upgrade() {
            refresh_presentation(&ui);
        }
    });
    let ui_document_font = Rc::downgrade(ui);
    style_manager.connect_document_font_name_notify(move |_| {
        if let Some(ui) = ui_document_font.upgrade() {
            refresh_presentation(&ui);
        }
    });
    let ui_monospace_font = Rc::downgrade(ui);
    style_manager.connect_monospace_font_name_notify(move |_| {
        if let Some(ui) = ui_monospace_font.upgrade() {
            refresh_presentation(&ui);
        }
    });
    let ui_scale = Rc::downgrade(ui);
    ui.read_view.connect_scale_factor_notify(move |_| {
        if let Some(ui) = ui_scale.upgrade() {
            refresh_presentation(&ui);
        }
    });
    let ui_editor_scale = Rc::downgrade(ui);
    ui.editor_view.connect_scale_factor_notify(move |_| {
        if let Some(ui) = ui_editor_scale.upgrade() {
            ui.refresh_editor_style_if_open();
        }
    });
    if let Some(settings) = gtk::Settings::default() {
        let ui_font = Rc::downgrade(ui);
        settings.connect_gtk_font_name_notify(move |_| {
            if let Some(ui) = ui_font.upgrade() {
                refresh_presentation(&ui);
            }
        });
        let ui_dpi = Rc::downgrade(ui);
        settings.connect_gtk_xft_dpi_notify(move |_| {
            if let Some(ui) = ui_dpi.upgrade() {
                refresh_presentation(&ui);
            }
        });
    }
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
            link_at_position(&view_tooltip, f64::from(x), f64::from(y)).is_some_and(|hit| {
                tooltip.set_text(Some(&hit.tooltip_text()));
                let description = hit.accessible_description();
                view_tooltip
                    .update_property(&[gtk::accessible::Property::Description(&description)]);
                true
            })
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
            && let Some(link) = link_at_position(&view_click, x, y)
        {
            ui_click.activate_link(&link.destination, Some(&link.label));
        }
    });
    ui.read_view.add_controller(click);

    let keys = gtk::EventControllerKey::new();
    let ui_keys = Rc::clone(ui);
    keys.connect_key_pressed(move |_, key, _, _| {
        if matches!(key, gtk::gdk::Key::Return | gtk::gdk::Key::KP_Enter) {
            let buffer = ui_keys.read_view.buffer();
            let iter = buffer.iter_at_mark(&buffer.get_insert());
            if let Some(link) = link_at_iter(&iter) {
                let description = link.accessible_description();
                ui_keys
                    .read_view
                    .update_property(&[gtk::accessible::Property::Description(&description)]);
                ui_keys.activate_link(&link.destination, Some(&link.label));
                return glib::Propagation::Stop;
            }
        }
        glib::Propagation::Proceed
    });
    ui.read_view.add_controller(keys);
}
