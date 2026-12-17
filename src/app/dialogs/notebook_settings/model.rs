//! Generated capability and plugin row models and override edit mapping.
//!
//! These UI-independent helpers describe the effective state of every
//! registered capability or plugin and map row actions to configuration edits.

use cartapacio::capabilities::registry_descriptors;
use cartapacio::i18n::t;
use cartapacio::notebook::config::ConfigEdit;
use cartapacio::notebook::settings::NotebookSettings;
use cartapacio::plugins::registry_descriptors as plugin_registry_descriptors;

/// Dialog title used by the Notebook Settings window.
pub(super) fn dialog_title() -> String {
    t("Notebook Settings")
}
/// Settings page title shown inside the dialog.
pub(super) fn page_title() -> String {
    t("Notebook")
}
/// Title of the own-settings group.
pub(super) fn own_group_title() -> String {
    t("Notebook")
}
/// Title of the ignored-folders group.
pub(super) fn ignored_group_title() -> String {
    t("Ignored Folders")
}
/// Title of the generated capability group.
pub(super) fn capability_group_title() -> String {
    t("Capabilities")
}
/// Title of the generated plugin group.
pub(super) fn plugin_group_title() -> String {
    t("Plugins")
}

/// Live shell effect triggered after one configuration edit is saved.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ConfigEditEffect {
    /// Rescan notebook surfaces and close an open page hidden by ignored folders.
    IgnoredFolders,
    /// Recompute effective features/plugins, update shell state, and rerender Read view.
    FeatureOverrides,
    /// Only settings that apply to future creations or activation changed.
    SettingsOnly,
}

/// Maps one successful configuration edit to its live shell effect.
pub(super) const fn config_edit_effect(edit: &ConfigEdit) -> ConfigEditEffect {
    match edit {
        ConfigEdit::AddIgnoredFolder(_) | ConfigEdit::RemoveIgnoredFolder(_) => {
            ConfigEditEffect::IgnoredFolders
        }
        ConfigEdit::SetCapabilityOverride { .. }
        | ConfigEdit::RemoveCapabilityOverride { .. }
        | ConfigEdit::SetPluginOverride { .. }
        | ConfigEdit::RemovePluginOverride { .. } => ConfigEditEffect::FeatureOverrides,
        ConfigEdit::SetInitialPage(_)
        | ConfigEdit::SetJournalFolder(_)
        | ConfigEdit::SetPageTemplate(_) => ConfigEditEffect::SettingsOnly,
    }
}

/// Returns whether Notebook Settings can open for the current notebook state.
pub(super) const fn can_open_notebook_settings(has_notebook: bool) -> bool {
    has_notebook
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct OverrideRowState {
    /// Registered capability or plugin identifier.
    pub(super) id: String,
    /// Row label from the registry descriptor.
    pub(super) label: String,
    /// Row description from the registry descriptor.
    pub(super) description: String,
    /// Effective enabled state after applying notebook overrides.
    pub(super) effective: bool,
    /// Whether the feature is available in this build.
    pub(super) available: bool,
    /// Unavailable reason shown as part of the subtitle when present.
    pub(super) reason: Option<String>,
    /// Whether the notebook explicitly overrides the app-wide preference.
    pub(super) overridden: bool,
}

/// Builds generated capability row states for an effective notebook settings snapshot.
pub(super) fn capability_row_states(settings: &NotebookSettings) -> Vec<OverrideRowState> {
    registry_descriptors()
        .into_iter()
        .map(|descriptor| OverrideRowState {
            effective: settings.is_enabled(&descriptor.id),
            available: descriptor.availability.is_available(),
            reason: descriptor.availability.reason().map(str::to_owned),
            overridden: settings.is_capability_overridden(&descriptor.id),
            id: descriptor.id,
            label: descriptor.label,
            description: descriptor.description,
        })
        .collect()
}

/// Builds generated shell plugin row states for an effective notebook settings snapshot.
pub(super) fn plugin_row_states(settings: &NotebookSettings) -> Vec<OverrideRowState> {
    plugin_registry_descriptors()
        .into_iter()
        .map(|descriptor| OverrideRowState {
            effective: settings.is_enabled(&descriptor.id),
            available: descriptor.availability.is_available(),
            reason: descriptor.availability.reason().map(str::to_owned),
            overridden: settings.is_plugin_overridden(&descriptor.id),
            id: descriptor.id,
            label: descriptor.label,
            description: descriptor.description,
        })
        .collect()
}

/// Which registry an override row edits.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum OverrideKind {
    /// Markdown capability override in `[capabilities]`.
    Capability,
    /// Shell plugin override in `[plugins]`.
    Plugin,
}

impl OverrideKind {
    /// Builds the explicit override edit for this row.
    pub(super) fn set_edit(self, id: &str, enabled: bool) -> ConfigEdit {
        match self {
            Self::Capability => ConfigEdit::SetCapabilityOverride {
                id: id.to_owned(),
                enabled,
            },
            Self::Plugin => ConfigEdit::SetPluginOverride {
                id: id.to_owned(),
                enabled,
            },
        }
    }

    /// Builds the reset edit that removes the explicit override.
    pub(super) fn remove_edit(self, id: &str) -> ConfigEdit {
        match self {
            Self::Capability => ConfigEdit::RemoveCapabilityOverride { id: id.to_owned() },
            Self::Plugin => ConfigEdit::RemovePluginOverride { id: id.to_owned() },
        }
    }

    /// Reports whether the identifier is overridden in `settings`.
    pub(super) fn is_overridden(self, settings: &NotebookSettings, id: &str) -> bool {
        match self {
            Self::Capability => settings.is_capability_overridden(id),
            Self::Plugin => settings.is_plugin_overridden(id),
        }
    }
}
