//! Generated capability and shell plugin preferences dialog.
//!
//! Preference rows are generated from the compile-time capability and shell
//! plugin registries. Each row is an accessible libadwaita switch row
//! reflecting requested state, with unavailable entries kept insensitive and
//! annotated with a reason. Toggling persists outside notebooks, applies shell
//! plugin changes immediately, and re-renders an open Read view.

use std::rc::Rc;

use adw::prelude::*;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::{FeatureSet, registry_descriptors, validate_descriptors};
use cartapacio::plugins::{
    ShellPluginSet, registry_descriptors as plugin_registry_descriptors,
    validate_descriptors as validate_plugin_descriptors,
};

use super::{ShellUi, set_accessible_label};

/// Builds one accessible switch row and wires its toggle callback.
fn build_feature_row(
    label: &str,
    description: &str,
    reason: Option<&str>,
    requested: bool,
    available: bool,
    on_toggle: impl Fn(bool) + 'static,
) -> adw::SwitchRow {
    let row = adw::SwitchRow::builder()
        .title(label)
        .subtitle(feature_subtitle(description, reason))
        .active(requested)
        .build();
    row.set_sensitive(available);
    set_accessible_label(&row, label);
    row.connect_active_notify(move |row| on_toggle(row.is_active()));
    row
}

/// Formats a preference row subtitle from its description and optional unavailable reason.
fn feature_subtitle(description: &str, reason: Option<&str>) -> String {
    reason.map_or_else(
        || description.to_owned(),
        |reason| format!("{description} — {reason}"),
    )
}

/// Returns the focusable widget for an available preference row.
fn row_focus_target(row: &adw::SwitchRow, available: bool) -> Option<gtk::Widget> {
    available.then(|| {
        row.activatable_widget()
            .unwrap_or_else(|| row.clone().upcast::<gtk::Widget>())
    })
}

impl ShellUi {
    /// Builds and presents the modal capability and plugin preferences dialog.
    pub(super) fn show_preferences(self: &Rc<Self>) {
        let descriptors = registry_descriptors();
        debug_assert!(
            validate_descriptors(&descriptors).is_ok(),
            "static capability registry must be valid"
        );
        let plugin_descriptors = plugin_registry_descriptors();
        debug_assert!(
            validate_plugin_descriptors(&plugin_descriptors).is_ok(),
            "static shell plugin registry must be valid"
        );

        let dialog = adw::PreferencesDialog::builder()
            .title("Preferences")
            .content_width(420)
            .build();
        let page = adw::PreferencesPage::builder().title("Features").build();
        let capability_group = adw::PreferencesGroup::builder()
            .title("Markdown")
            .description("Enable optional Read-view Markdown capabilities")
            .build();
        let plugin_group = adw::PreferencesGroup::builder()
            .title("Plugins")
            .description("Enable optional shell plugins")
            .build();

        let mut first_focus: Option<gtk::Widget> = None;
        for descriptor in descriptors {
            let available = descriptor.availability.is_available();
            let requested = self.state.borrow().preferences.is_requested(&descriptor.id);
            let capability_id = descriptor.id.clone();
            let ui = Rc::clone(self);
            let row = build_feature_row(
                &descriptor.label,
                &descriptor.description,
                descriptor.availability.reason(),
                requested,
                available,
                move |active| ui.set_feature_requested(&capability_id, active),
            );
            if first_focus.is_none() {
                first_focus = row_focus_target(&row, available);
            }
            capability_group.add(&row);
        }
        for descriptor in plugin_descriptors {
            let available = descriptor.availability.is_available();
            let requested = self.state.borrow().preferences.is_requested(&descriptor.id);
            let plugin_id = descriptor.id.clone();
            let ui = Rc::clone(self);
            let row = build_feature_row(
                &descriptor.label,
                &descriptor.description,
                descriptor.availability.reason(),
                requested,
                available,
                move |active| ui.set_feature_requested(&plugin_id, active),
            );
            if first_focus.is_none() {
                first_focus = row_focus_target(&row, available);
            }
            plugin_group.add(&row);
        }
        page.add(&capability_group);
        page.add(&plugin_group);
        dialog.add(&page);
        dialog.present(Some(&self.window));
        if let Some(target) = first_focus {
            let _ = glib::idle_add_local_once(move || {
                let _ = target.grab_focus();
            });
        }
    }

    /// Updates, persists, and applies one capability or shell plugin state change.
    fn set_feature_requested(self: &Rc<Self>, id: &str, enabled: bool) {
        let (store, preferences) = {
            let mut state = self.state.borrow_mut();
            if !state.preferences.set_requested(id, enabled) {
                return;
            }
            let store = state.preferences_store.clone();
            let preferences = state.preferences.clone();
            state.features = FeatureSet::from_requested(&state.preferences);
            state.plugins = ShellPluginSet::from_requested(&state.preferences);
            (store, preferences)
        };
        if store.save(&preferences).is_err() {
            self.show_toast("Couldn't save preferences");
        }
        self.apply_shell_plugin_state();
        if self.is_read_page_active() {
            self.render_read_view();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::feature_subtitle;

    #[test]
    fn feature_row_subtitles_include_descriptions_and_unavailable_reasons() {
        assert_eq!(
            feature_subtitle("Show backlinks in page properties", None),
            "Show backlinks in page properties"
        );
        assert_eq!(
            feature_subtitle("Typeset formulas", Some("Renderer missing")),
            "Typeset formulas — Renderer missing"
        );
    }
}
