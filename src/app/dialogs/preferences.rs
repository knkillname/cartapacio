//! Color theme and generated feature preferences.
//!
//! Preference rows include an accessible Adwaita combo row for the app-wide
//! color theme plus generated capability and shell plugin rows from the
//! compile-time registries. Changes persist outside notebooks, apply polarity
//! immediately, and re-render an open Read view without modifying note files.

use std::rc::Rc;

use adw::prelude::*;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::{registry_descriptors, validate_descriptors};
use cartapacio::plugins::{
    registry_descriptors as plugin_registry_descriptors,
    validate_descriptors as validate_plugin_descriptors,
};
use cartapacio::theme::{COLOR_THEMES, ColorTheme};

use crate::app::mnemonics::{MnemonicAllocator, mnemonic_label};
use crate::app::style::apply_color_theme;
use crate::app::{ShellUi, set_accessible_label};

/// Returns the preferred access key for a registered capability or plugin row.
pub(in crate::app) fn feature_mnemonic(id: &str) -> Option<char> {
    match id {
        "toc" => Some('T'),
        "math" => Some('L'),
        "mermaid" => Some('M'),
        "page-information" => Some('I'),
        "journal" => Some('J'),
        "tasks-explorer" => Some('E'),
        _ => None,
    }
}

/// Builds one accessible switch row and wires its toggle callback.
pub(in crate::app) fn build_feature_row(
    label: &str,
    mnemonic: Option<char>,
    description: &str,
    reason: Option<&str>,
    requested: bool,
    available: bool,
    on_toggle: impl Fn(bool) + 'static,
) -> adw::SwitchRow {
    let row = adw::SwitchRow::builder()
        .title(mnemonic_label(label, mnemonic))
        .use_underline(true)
        .subtitle(feature_subtitle(description, reason))
        .active(requested)
        .build();
    row.set_sensitive(available);
    set_accessible_label(&row, label);
    row.connect_active_notify(move |row| on_toggle(row.is_active()));
    row
}

/// Formats a preference row subtitle from its description and optional unavailable reason.
pub(in crate::app) fn feature_subtitle(description: &str, reason: Option<&str>) -> String {
    reason.map_or_else(
        || description.to_owned(),
        |reason| format!("{description} — {reason}"),
    )
}

/// Builds one accessible combo row with stable option labels and initial selection.
fn build_choice_row(
    title: &str,
    mnemonic: Option<char>,
    subtitle: &str,
    labels: &[&str],
    selected: u32,
) -> adw::ComboRow {
    let model = gtk::StringList::new(labels);
    let row = adw::ComboRow::builder()
        .title(mnemonic_label(title, mnemonic))
        .use_underline(true)
        .subtitle(subtitle)
        .model(&model)
        .selected(selected)
        .build();
    set_accessible_label(&row, title);
    row
}

/// Returns the selected index for a preference value in its ordered option list.
fn selected_index<T: PartialEq + Copy>(options: &[T], value: T) -> u32 {
    options
        .iter()
        .position(|option| *option == value)
        .and_then(|index| u32::try_from(index).ok())
        .unwrap_or(0)
}

impl ShellUi {
    /// Builds the color-theme preference group and its initial focus target.
    fn build_color_theme_group(
        self: &Rc<Self>,
        mnemonics: &mut MnemonicAllocator,
    ) -> (adw::PreferencesGroup, gtk::Widget) {
        let group = adw::PreferencesGroup::builder()
            .title("Appearance")
            .description(
                "Use Automatic to follow system colors, or choose a color theme for the whole app and Read view",
            )
            .build();
        let labels: Vec<&str> = COLOR_THEMES.iter().map(|item| item.label()).collect();
        let current = self.state.borrow().preferences.color_theme();
        let mnemonic = mnemonics.claim("Color Theme", Some('C'));
        let row = build_choice_row(
            "Color Theme",
            mnemonic,
            "Named themes also set the application light or dark style",
            &labels,
            selected_index(&COLOR_THEMES, current),
        );
        let ui = Rc::clone(self);
        row.connect_selected_notify(move |row| {
            let Some(theme) = usize::try_from(row.selected())
                .ok()
                .and_then(|index| COLOR_THEMES.get(index))
                .copied()
            else {
                return;
            };
            ui.set_color_theme(theme);
        });
        let focus: gtk::Widget = row.clone().upcast();
        group.add(&row);
        (group, focus)
    }

    /// Builds and presents the modal preferences dialog.
    pub(in crate::app) fn show_preferences(self: &Rc<Self>) {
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
        let page = adw::PreferencesPage::builder().title("General").build();
        let mut mnemonics = MnemonicAllocator::new();
        let (color_theme_group, first_focus) = self.build_color_theme_group(&mut mnemonics);
        let capability_group = adw::PreferencesGroup::builder()
            .title("Markdown")
            .description("Enable optional Read-view Markdown capabilities")
            .build();
        let plugin_group = adw::PreferencesGroup::builder()
            .title("Plugins")
            .description("Enable optional shell plugins")
            .build();

        for descriptor in descriptors {
            let available = descriptor.availability.is_available();
            let requested = self
                .state
                .borrow()
                .preferences
                .requested()
                .is_requested(&descriptor.id);
            let capability_id = descriptor.id.clone();
            let mnemonic = mnemonics.claim(&descriptor.label, feature_mnemonic(&descriptor.id));
            let ui = Rc::clone(self);
            let row = build_feature_row(
                &descriptor.label,
                mnemonic,
                &descriptor.description,
                descriptor.availability.reason(),
                requested,
                available,
                move |active| ui.set_feature_requested(&capability_id, active),
            );
            capability_group.add(&row);
        }
        for descriptor in plugin_descriptors {
            let available = descriptor.availability.is_available();
            let requested = self
                .state
                .borrow()
                .preferences
                .requested()
                .is_requested(&descriptor.id);
            let plugin_id = descriptor.id.clone();
            let mnemonic = mnemonics.claim(&descriptor.label, feature_mnemonic(&descriptor.id));
            let ui = Rc::clone(self);
            let row = build_feature_row(
                &descriptor.label,
                mnemonic,
                &descriptor.description,
                descriptor.availability.reason(),
                requested,
                available,
                move |active| ui.set_feature_requested(&plugin_id, active),
            );
            plugin_group.add(&row);
        }
        page.add(&color_theme_group);
        page.add(&capability_group);
        page.add(&plugin_group);
        dialog.add(&page);
        dialog.present(Some(&self.window));
        let _ = glib::idle_add_local_once(move || {
            let _ = first_focus.grab_focus();
        });
    }

    /// Updates, persists, applies, and live-renders the app-wide color theme.
    fn set_color_theme(self: &Rc<Self>, theme: ColorTheme) {
        let (store, preferences) = {
            let mut state = self.state.borrow_mut();
            if state.preferences.color_theme() == theme {
                return;
            }
            state.preferences.set_color_theme(theme);
            (state.preferences_store.clone(), state.preferences.clone())
        };
        apply_color_theme(theme);
        if store.save_app(&preferences).is_err() {
            self.show_toast("Couldn’t save preferences");
        }
        self.rerender_read_if_active();
    }

    /// Updates, persists, and applies one capability or shell plugin state change.
    fn set_feature_requested(self: &Rc<Self>, id: &str, enabled: bool) {
        let (store, preferences) = {
            let mut state = self.state.borrow_mut();
            if !state.preferences.requested_mut().set_requested(id, enabled) {
                return;
            }
            (state.preferences_store.clone(), state.preferences.clone())
        };
        self.recompute_effective_settings();
        if store.save_app(&preferences).is_err() {
            self.show_toast("Couldn’t save preferences");
        }
        self.apply_shell_plugin_state();
        if self.is_read_page_active() {
            self.render_read_view();
        }
    }
}

#[cfg(test)]
mod tests {
    use cartapacio::theme::{COLOR_THEMES, ColorTheme};

    use super::{feature_subtitle, selected_index};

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

    #[test]
    fn choice_rows_select_current_preference_and_fall_back_to_first_option() {
        assert_eq!(selected_index(&COLOR_THEMES, ColorTheme::Automatic), 0_u32);
        assert_eq!(selected_index(&COLOR_THEMES, ColorTheme::Dracula), 2_u32);
        assert_eq!(selected_index(&COLOR_THEMES, ColorTheme::IdleNew), 5_u32);
        assert_eq!(selected_index(&COLOR_THEMES, ColorTheme::IdleDark), 6_u32);
        assert_eq!(selected_index(&COLOR_THEMES, ColorTheme::OneDark), 12_u32);
    }
}
