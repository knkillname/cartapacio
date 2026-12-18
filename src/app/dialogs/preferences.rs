//! App-wide color-theme preferences.
//!
//! Preferences presents the accessible Adwaita combo row for the app-wide
//! color theme. Changes persist outside notebooks and apply polarity
//! immediately, re-rendering an open Read view without modifying note files.
//! Optional Markdown capabilities and shell plugins are configured per notebook
//! in Notebook Settings.

use std::rc::Rc;

use adw::prelude::*;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::i18n::t;
use cartapacio::theme::{COLOR_THEMES, ColorTheme};

use crate::app::mnemonics::{MnemonicAllocator, mnemonic_label, plain_label};
use crate::app::style::apply_color_theme;
use crate::app::{ShellUi, set_accessible_label};

/// Builds one accessible combo row with stable option labels and initial selection.
fn build_choice_row(
    title: &str,
    mnemonic: Option<char>,
    subtitle: &str,
    labels: &[String],
    selected: u32,
) -> adw::ComboRow {
    let label_refs: Vec<&str> = labels.iter().map(String::as_str).collect();
    let model = gtk::StringList::new(&label_refs);
    let row = adw::ComboRow::builder()
        .title(mnemonic_label(title, mnemonic))
        .use_underline(true)
        .subtitle(subtitle)
        .model(&model)
        .selected(selected)
        .build();
    set_accessible_label(&row, &plain_label(title));
    row
}

/// Returns the color themes sorted by their active localized display label.
fn ordered_themes() -> Vec<ColorTheme> {
    let mut themes = COLOR_THEMES.to_vec();
    themes.sort_by_cached_key(|theme| theme.label().to_lowercase());
    themes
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
            .title(t("Appearance"))
            .description(t(
                "Use Automatic to follow system colors, or choose a color theme for the whole app and Read view",
            ))
            .build();
        let themes = ordered_themes();
        let labels: Vec<String> = themes.iter().map(|theme| theme.label()).collect();
        let current = self.state.borrow().preferences.color_theme();
        let color_theme_label = t("Color Theme");
        let mnemonic = mnemonics.claim(&color_theme_label, Some('C'));
        let row = build_choice_row(
            &color_theme_label,
            mnemonic,
            &t("Named themes also set the application light or dark style"),
            &labels,
            selected_index(&themes, current),
        );
        let ui = Rc::clone(self);
        row.connect_selected_notify(move |row| {
            let Some(theme) = usize::try_from(row.selected())
                .ok()
                .and_then(|index| themes.get(index))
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
        let dialog = adw::PreferencesDialog::builder()
            .title(t("Preferences"))
            .content_width(560)
            .build();
        let page = adw::PreferencesPage::builder().title(t("General")).build();
        let mut mnemonics = MnemonicAllocator::new();
        let (color_theme_group, first_focus) = self.build_color_theme_group(&mut mnemonics);
        page.add(&color_theme_group);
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
            self.show_toast(&t("Couldn’t save preferences"));
        }
        self.rerender_read_if_active();
        self.refresh_editor_style_if_open();
    }
}

#[cfg(test)]
mod tests {
    use cartapacio::theme::ColorTheme;

    use super::{ordered_themes, selected_index};

    #[test]
    fn choice_rows_select_current_preference_and_fall_back_to_first_option() {
        let themes = ordered_themes();
        assert_eq!(
            themes,
            vec![
                ColorTheme::Automatic,
                ColorTheme::Dracula,
                ColorTheme::GitHubDark,
                ColorTheme::GitHubLight,
                ColorTheme::GruvboxDark,
                ColorTheme::GruvboxLight,
                ColorTheme::IdleDark,
                ColorTheme::IdleNew,
                ColorTheme::Monokai,
                ColorTheme::OneDark,
                ColorTheme::OneLight,
                ColorTheme::SolarizedDark,
                ColorTheme::SolarizedLight,
                ColorTheme::ZimDark,
                ColorTheme::ZimLight,
            ]
        );
        assert_eq!(selected_index(&themes, ColorTheme::Automatic), 0_u32);
        assert_eq!(selected_index(&themes, ColorTheme::Dracula), 1_u32);
        assert_eq!(selected_index(&themes, ColorTheme::IdleNew), 7_u32);
        assert_eq!(selected_index(&themes, ColorTheme::IdleDark), 6_u32);
        assert_eq!(selected_index(&themes, ColorTheme::OneDark), 9_u32);
        assert_eq!(selected_index(&themes, ColorTheme::ZimLight), 14_u32);
        assert_eq!(selected_index(&themes, ColorTheme::ZimDark), 13_u32);
    }
}
