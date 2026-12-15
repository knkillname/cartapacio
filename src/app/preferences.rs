//! Generated capability preferences dialog.
//!
//! Preference rows are generated from the compile-time capability registry.
//! Each row is an accessible libadwaita switch row reflecting requested state,
//! with unavailable capabilities kept insensitive and annotated with a reason.
//! Toggling persists outside notebooks and re-renders an open Read view.

use std::rc::Rc;

use adw::prelude::*;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::{FeatureSet, registry_descriptors, validate_descriptors};

use super::{ShellUi, ViewMode, set_accessible_label};

impl ShellUi {
    /// Builds and presents the modal capability preferences dialog.
    pub(super) fn show_preferences(self: &Rc<Self>) {
        let descriptors = registry_descriptors();
        debug_assert!(
            validate_descriptors(&descriptors).is_ok(),
            "static capability registry must be valid"
        );

        let dialog = adw::PreferencesDialog::builder()
            .title("Preferences")
            .content_width(420)
            .build();
        let page = adw::PreferencesPage::builder()
            .title("Capabilities")
            .build();
        let group = adw::PreferencesGroup::builder()
            .title("Markdown")
            .description("Enable optional Read-view Markdown capabilities")
            .build();

        let mut first_focus: Option<gtk::Widget> = None;
        for descriptor in descriptors {
            let mut subtitle = descriptor.description.clone();
            if let Some(reason) = descriptor.availability.reason() {
                subtitle = format!("{subtitle} — {reason}");
            }
            let requested = self.state.borrow().preferences.is_requested(&descriptor.id);
            let row = adw::SwitchRow::builder()
                .title(descriptor.label.clone())
                .subtitle(subtitle)
                .active(requested)
                .build();
            row.set_sensitive(descriptor.availability.is_available());
            set_accessible_label(&row, &descriptor.label);

            let capability_id = descriptor.id.clone();
            let ui = Rc::clone(self);
            row.connect_active_notify(move |row| {
                ui.set_capability_requested(&capability_id, row.is_active());
            });

            if first_focus.is_none() {
                first_focus = descriptor
                    .availability
                    .is_available()
                    .then(|| row.activatable_widget())
                    .flatten()
                    .or_else(|| {
                        descriptor
                            .availability
                            .is_available()
                            .then(|| row.clone().upcast::<gtk::Widget>())
                    });
            }
            group.add(&row);
        }
        page.add(&group);
        dialog.add(&page);
        dialog.present(Some(&self.window));
        if let Some(target) = first_focus {
            let _ = glib::idle_add_local_once(move || {
                let _ = target.grab_focus();
            });
        }
    }

    /// Updates, persists, and applies one capability requested-state change.
    fn set_capability_requested(self: &Rc<Self>, id: &str, enabled: bool) {
        let (store, preferences) = {
            let mut state = self.state.borrow_mut();
            if !state.preferences.set_requested(id, enabled) {
                return;
            }
            let store = state.preferences_store.clone();
            let preferences = state.preferences.clone();
            state.features = FeatureSet::from_requested(&state.preferences);
            (store, preferences)
        };
        if store.save(&preferences).is_err() {
            self.show_toast("Couldn't save preferences");
        }
        if self.is_read_page_active() {
            self.render_read_view();
        }
    }

    /// Reports whether a page is currently displayed in Read mode.
    fn is_read_page_active(&self) -> bool {
        let state = self.state.borrow();
        state.view_mode == ViewMode::Read
            && !state.showing_tasks
            && state.selected_note.is_some()
            && state.note.is_some()
            && self.content_stack.visible_child_name().as_deref() == Some("note")
    }
}
