//! Compile-time registry of optional shell plugins.
//!
//! Shell plugins are statically compiled modules that add optional surfaces to
//! the application shell without runtime loading, external files, or a plugin
//! ABI. Each plugin exposes a [`ShellPluginDescriptor`] with a stable kebab-case
//! identifier, display metadata, default enabled state, and availability.
//! Core plugin modules MUST NOT depend on GTK; the front end owns widgets and
//! queries activation through [`ShellPluginSet`].
//!
//! # Examples
//!
//! ```
//! use cartapacio::plugins::{TASKS_EXPLORER_ID, descriptor_for, registry_descriptors};
//!
//! let descriptor = descriptor_for(TASKS_EXPLORER_ID).expect("tasks explorer plugin");
//! assert!(descriptor.default_enabled);
//! assert!(!registry_descriptors().is_empty());
//! ```

use std::collections::BTreeSet;

use crate::capabilities::{Availability, RequestedPreferences, is_kebab_case};

/// Stable identifier of the pending-tasks explorer shell plugin.
pub const TASKS_EXPLORER_ID: &str = "tasks-explorer";

/// Compile-time ordered list of all shell plugins compiled into the app.
pub static SHELL_PLUGINS: &[&dyn ShellPlugin] = &[&TasksExplorerPlugin];

/// Metadata describing one registered shell plugin.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShellPluginDescriptor {
    /// Stable kebab-case plugin identifier.
    pub id: String,
    /// Header-capitalized label shown in Preferences.
    pub label: String,
    /// Short description of the plugin's shell behavior.
    pub description: String,
    /// Whether the plugin is requested when no preference is saved.
    pub default_enabled: bool,
    /// Whether the plugin is available in this build.
    pub availability: Availability,
}

impl ShellPluginDescriptor {
    /// Creates a descriptor with an available status.
    #[must_use]
    pub fn new(
        id: impl Into<String>,
        label: impl Into<String>,
        description: impl Into<String>,
        default_enabled: bool,
    ) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            description: description.into(),
            default_enabled,
            availability: Availability::Available,
        }
    }

    /// Returns a copy of this descriptor marked unavailable with `reason`.
    #[must_use]
    pub fn unavailable(mut self, reason: impl Into<String>) -> Self {
        self.availability = Availability::Unavailable(reason.into());
        self
    }
}

/// Errors found while validating shell plugin descriptors.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum RegistryError {
    /// A descriptor identifier is empty or is not stable kebab-case.
    #[error("invalid plugin identifier `{0}`")]
    InvalidIdentifier(String),
    /// Two descriptors use the same identifier.
    #[error("duplicate plugin identifier `{0}`")]
    DuplicateIdentifier(String),
    /// A descriptor label or description is empty.
    #[error("plugin `{0}` has an empty label or description")]
    EmptyMetadata(String),
    /// An unavailable plugin lacks a user-facing reason.
    #[error("unavailable plugin `{0}` has no reason")]
    MissingAvailabilityReason(String),
}

/// Contract implemented by one compile-time shell plugin.
pub trait ShellPlugin: Sync {
    /// Returns the plugin's static descriptor.
    fn descriptor(&self) -> ShellPluginDescriptor;
}

/// Pending-tasks explorer plugin descriptor implementation.
pub struct TasksExplorerPlugin;

impl ShellPlugin for TasksExplorerPlugin {
    fn descriptor(&self) -> ShellPluginDescriptor {
        ShellPluginDescriptor::new(
            TASKS_EXPLORER_ID,
            "Tasks Explorer",
            "Show pending Markdown tasks from every page in the header bar",
            true,
        )
    }
}

/// Returns descriptors for every compiled shell plugin in registry order.
#[must_use]
pub fn registry_descriptors() -> Vec<ShellPluginDescriptor> {
    SHELL_PLUGINS
        .iter()
        .map(|plugin| plugin.descriptor())
        .collect()
}

/// Finds a compiled shell plugin descriptor by stable identifier.
#[must_use]
pub fn descriptor_for(id: &str) -> Option<ShellPluginDescriptor> {
    SHELL_PLUGINS
        .iter()
        .map(|plugin| plugin.descriptor())
        .find(|descriptor| descriptor.id == id)
}

/// Validates descriptors for unique kebab-case identifiers and non-empty metadata.
///
/// # Errors
///
/// Returns the first [`RegistryError`] describing an invalid descriptor.
pub fn validate_descriptors(descriptors: &[ShellPluginDescriptor]) -> Result<(), RegistryError> {
    let mut seen = BTreeSet::new();
    for descriptor in descriptors {
        if !is_kebab_case(&descriptor.id) {
            return Err(RegistryError::InvalidIdentifier(descriptor.id.clone()));
        }
        if !seen.insert(descriptor.id.as_str()) {
            return Err(RegistryError::DuplicateIdentifier(descriptor.id.clone()));
        }
        if descriptor.label.trim().is_empty() || descriptor.description.trim().is_empty() {
            return Err(RegistryError::EmptyMetadata(descriptor.id.clone()));
        }
        if let Availability::Unavailable(reason) = &descriptor.availability
            && reason.trim().is_empty()
        {
            return Err(RegistryError::MissingAvailabilityReason(
                descriptor.id.clone(),
            ));
        }
    }
    Ok(())
}

/// Resolved active shell plugins for the current preference state.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ShellPluginSet {
    active: BTreeSet<String>,
}

impl ShellPluginSet {
    /// Returns an empty plugin set with no active shell plugins.
    #[must_use]
    pub fn empty() -> Self {
        Self::default()
    }

    /// Resolves active shell plugins from requested preferences and descriptors.
    ///
    /// A plugin is active only when requested and available; unknown requested
    /// identifiers are ignored.
    #[must_use]
    pub fn resolve(
        descriptors: &[ShellPluginDescriptor],
        requested: &RequestedPreferences,
    ) -> Self {
        let active = descriptors
            .iter()
            .filter(|descriptor| {
                descriptor.availability.is_available() && requested.is_requested(&descriptor.id)
            })
            .map(|descriptor| descriptor.id.clone())
            .collect();
        Self { active }
    }

    /// Resolves active shell plugins against the compiled registry.
    #[must_use]
    pub fn from_requested(requested: &RequestedPreferences) -> Self {
        Self::resolve(&registry_descriptors(), requested)
    }

    /// Reports whether a shell plugin is active.
    #[must_use]
    pub fn is_active(&self, id: &str) -> bool {
        self.active.contains(id)
    }

    /// Returns active plugin identifiers in sorted order.
    #[must_use]
    pub fn active_ids(&self) -> Vec<&str> {
        self.active.iter().map(String::as_str).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::{
        ShellPluginDescriptor, ShellPluginSet, TASKS_EXPLORER_ID, descriptor_for,
        registry_descriptors, validate_descriptors,
    };
    use crate::capabilities::RequestedPreferences;

    #[test]
    fn compiled_plugin_registry_is_valid_and_contains_tasks_explorer() {
        assert!(validate_descriptors(&registry_descriptors()).is_ok());
        let descriptor = descriptor_for(TASKS_EXPLORER_ID).expect("tasks explorer descriptor");
        assert_eq!(descriptor.id, "tasks-explorer");
        assert_eq!(descriptor.label, "Tasks Explorer");
        assert_ne!(descriptor.description.trim(), "");
        assert!(descriptor.default_enabled);
        assert!(descriptor.availability.is_available());
    }

    #[test]
    fn validation_rejects_duplicates_invalid_ids_and_missing_metadata() {
        let valid = ShellPluginDescriptor::new("valid-id", "Valid", "Description", true);
        assert!(validate_descriptors(std::slice::from_ref(&valid)).is_ok());

        let duplicate = vec![valid.clone(), valid];
        assert!(validate_descriptors(&duplicate).is_err());

        for id in [
            "",
            "Upper",
            "with space",
            "-leading",
            "trailing-",
            "double--dash",
        ] {
            let invalid = ShellPluginDescriptor::new(id, "Valid", "Description", true);
            assert!(validate_descriptors(&[invalid]).is_err(), "id {id:?}");
        }

        let empty_label = ShellPluginDescriptor::new("id", " ", "Description", true);
        assert!(validate_descriptors(&[empty_label]).is_err());

        let empty_description = ShellPluginDescriptor::new("id", "Label", " ", true);
        assert!(validate_descriptors(&[empty_description]).is_err());

        let missing_reason =
            ShellPluginDescriptor::new("id", "Label", "Description", true).unavailable(" ");
        assert!(validate_descriptors(&[missing_reason]).is_err());
    }

    #[test]
    fn unknown_plugin_identifiers_have_no_descriptor() {
        assert!(descriptor_for("unknown").is_none());
    }

    #[test]
    fn plugin_set_resolves_defaults_disabled_and_unavailable_states() {
        let mut requested = RequestedPreferences::default();
        let defaults = ShellPluginSet::from_requested(&requested);
        assert!(defaults.is_active(TASKS_EXPLORER_ID));
        assert!(!defaults.is_active("unknown"));

        assert!(requested.set_requested(TASKS_EXPLORER_ID, false));
        let disabled = ShellPluginSet::from_requested(&requested);
        assert!(!disabled.is_active(TASKS_EXPLORER_ID));

        assert!(requested.set_requested(TASKS_EXPLORER_ID, true));
        let descriptors = vec![
            ShellPluginDescriptor::new(TASKS_EXPLORER_ID, "Tasks Explorer", "Desc", true)
                .unavailable("Not built"),
        ];
        let unavailable = ShellPluginSet::resolve(&descriptors, &requested);
        assert!(!unavailable.is_active(TASKS_EXPLORER_ID));
        assert!(requested.is_requested(TASKS_EXPLORER_ID));
        assert!(!requested.set_requested("unknown", true));
    }

    #[test]
    fn disabling_tasks_explorer_keeps_markdown_task_preview_baseline() {
        let mut requested = RequestedPreferences::default();
        assert!(requested.set_requested(TASKS_EXPLORER_ID, false));
        assert!(!ShellPluginSet::from_requested(&requested).is_active(TASKS_EXPLORER_ID));
        let features = crate::capabilities::FeatureSet::from_requested(&requested);
        let document = crate::markdown::parse_markdown_with("- [ ] Pending\n- [x] Done", &features);
        let debug = format!("{document:?}");
        assert!(debug.contains("TaskMarker(false)"));
        assert!(debug.contains("TaskMarker(true)"));
    }
}
