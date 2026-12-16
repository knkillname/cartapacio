use super::{
    JOURNAL_ID, ShellPluginDescriptor, ShellPluginSet, TASKS_EXPLORER_ID, descriptor_for,
    registry_descriptors, validate_descriptors,
};
use crate::capabilities::RequestedPreferences;
use crate::notebook::config::parse_config;
use crate::notebook::settings::NotebookSettings;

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
fn journal_plugin_is_registered_default_enabled_and_can_be_disabled() {
    let descriptor = descriptor_for(JOURNAL_ID).expect("journal descriptor");
    assert_eq!(descriptor.id, "journal");
    assert_eq!(descriptor.label, "Journal");
    assert_ne!(descriptor.description.trim(), "");
    assert!(descriptor.default_enabled);
    assert!(descriptor.availability.is_available());

    let mut requested = RequestedPreferences::default();
    assert!(ShellPluginSet::from_requested(&requested).is_active(JOURNAL_ID));
    assert!(requested.set_requested(JOURNAL_ID, false));
    assert!(!ShellPluginSet::from_requested(&requested).is_active(JOURNAL_ID));
}

#[test]
fn unavailable_journal_plugin_keeps_preference_without_activating() {
    let requested = RequestedPreferences::default();
    let descriptors = vec![
        ShellPluginDescriptor::new(JOURNAL_ID, "Journal", "Desc", true).unavailable("Not built"),
    ];
    assert!(!ShellPluginSet::resolve(&descriptors, &requested).is_active(JOURNAL_ID));
    assert!(requested.is_requested(JOURNAL_ID));
}

#[test]
fn notebook_override_disables_journal_plugin_without_changing_app_preference() {
    let app_preferences = RequestedPreferences::default();
    assert!(app_preferences.is_requested(JOURNAL_ID));
    let config = parse_config("[plugins]\njournal = false\n").unwrap().config;
    let settings = NotebookSettings::resolve(&app_preferences, &config);
    assert!(settings.is_plugin_overridden(JOURNAL_ID));
    assert!(!settings.is_enabled(JOURNAL_ID));
    assert!(!settings.plugins().is_active(JOURNAL_ID));
    assert!(app_preferences.is_requested(JOURNAL_ID));

    let inherited = NotebookSettings::resolve(&app_preferences, &parse_config("").unwrap().config);
    assert!(inherited.plugins().is_active(JOURNAL_ID));
    assert!(!inherited.is_plugin_overridden(JOURNAL_ID));
}

#[test]
fn disabling_tasks_explorer_keeps_markdown_task_preview_baseline() {
    let mut requested = RequestedPreferences::default();
    assert!(requested.set_requested(TASKS_EXPLORER_ID, false));
    assert!(!ShellPluginSet::from_requested(&requested).is_active(TASKS_EXPLORER_ID));
    let features = crate::capabilities::FeatureSet::from_requested(&requested);
    let document =
        crate::document::markdown::parse_markdown_with("- [ ] Pending\n- [x] Done", &features);
    let debug = format!("{document:?}");
    assert!(debug.contains("TaskMarker(false)"));
    assert!(debug.contains("TaskMarker(true)"));
}
