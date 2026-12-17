use std::fs;
use std::path::{Path, PathBuf};

use super::{NotebookSettings, PageTemplateResolution};
use crate::capabilities::{RequestedPreferences, registry_descriptors};
use crate::notebook::config::{NotebookConfig, parse_config};
use crate::plugins::{TASKS_EXPLORER_ID, registry_descriptors as plugin_descriptors};
use crate::test_support::TempDir;

#[test]
fn notebook_overrides_win_over_app_preferences_without_mutating_them() {
    let mut preferences = RequestedPreferences::default();
    assert!(preferences.set_requested("mermaid", true));
    assert!(preferences.set_requested(TASKS_EXPLORER_ID, true));
    let config =
        parse_config("[capabilities]\nmermaid = false\n[plugins]\ntasks-explorer = false\n")
            .unwrap()
            .config;
    let original = preferences.clone();
    let settings = NotebookSettings::resolve(&preferences, &config);
    assert_eq!(preferences, original);
    assert!(!settings.is_enabled("mermaid"));
    assert!(!settings.features().is_active("mermaid"));
    assert!(!settings.is_enabled(TASKS_EXPLORER_ID));
    assert!(!settings.plugins().is_active(TASKS_EXPLORER_ID));
    assert!(settings.is_capability_overridden("mermaid"));
    assert!(settings.is_plugin_overridden(TASKS_EXPLORER_ID));
    assert!(preferences.is_requested("mermaid"));
    assert!(preferences.is_requested(TASKS_EXPLORER_ID));
}

#[test]
fn unspecified_settings_inherit_and_reset_returns_to_app_preferences() {
    let config = NotebookConfig::default();
    let mut preferences = RequestedPreferences::default();
    let inherited = NotebookSettings::resolve(&preferences, &config);
    assert!(inherited.is_enabled("mermaid"));
    assert!(!inherited.is_capability_overridden("mermaid"));
    assert!(!inherited.is_plugin_overridden(TASKS_EXPLORER_ID));

    assert!(preferences.set_requested("mermaid", false));
    let changed = NotebookSettings::resolve(&preferences, &config);
    assert!(!changed.features().is_active("mermaid"));

    let overridden = parse_config("[capabilities]\nmermaid = true\n")
        .unwrap()
        .config;
    let pinned = NotebookSettings::resolve(&preferences, &overridden);
    assert!(pinned.features().is_active("mermaid"));
    assert!(pinned.is_capability_overridden("mermaid"));

    let reset = NotebookSettings::resolve(&preferences, &config);
    assert!(!reset.features().is_active("mermaid"));
    assert!(!reset.is_capability_overridden("mermaid"));
}

#[test]
fn unknown_identifiers_are_ignored_without_overrides_or_effect() {
    let config = parse_config(
        "[capabilities]\nfuture-capability = false\nmath = true\n[plugins]\nunknown = false\n",
    )
    .unwrap()
    .config;
    let mut preferences = RequestedPreferences::default();
    assert!(preferences.set_requested("math", false));
    assert!(preferences.set_requested(TASKS_EXPLORER_ID, true));
    let settings = NotebookSettings::resolve(&preferences, &config);
    assert!(!settings.is_capability_overridden("future-capability"));
    assert!(!settings.is_plugin_overridden("unknown"));
    assert!(settings.is_capability_overridden("math"));
    assert!(settings.is_enabled("math"));
    assert!(settings.is_enabled(TASKS_EXPLORER_ID));
    for descriptor in registry_descriptors() {
        assert_eq!(
            settings.is_capability_overridden(&descriptor.id),
            descriptor.id == "math"
        );
    }
    for descriptor in plugin_descriptors() {
        assert!(!settings.is_plugin_overridden(&descriptor.id));
    }
}

#[test]
fn own_settings_resolve_defaults_and_normalized_paths() {
    let defaults =
        NotebookSettings::resolve(&RequestedPreferences::default(), &NotebookConfig::default());
    assert_eq!(defaults.journal_folder(), Path::new("Journal"));
    assert_eq!(defaults.ignored_folders(), &[] as &[PathBuf]);
    assert_eq!(defaults.initial_page(), None);
    assert_eq!(defaults.page_template(), None);

    let config = parse_config(
        "initial_page = \"Start\"\nignored_folders = [\"Archive\"]\n[journal]\nfolder = \"Diario\"\n[page]\ntemplate = \"Templates/Page\"\n",
    )
    .unwrap()
    .config;
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &config);
    assert_eq!(settings.initial_page(), Some(Path::new("Start.md")));
    assert_eq!(settings.ignored_folders(), &[PathBuf::from("Archive")]);
    assert_eq!(settings.journal_folder(), Path::new("Diario"));
    assert_eq!(
        settings.page_template(),
        Some(Path::new("Templates/Page.md"))
    );
    assert!(settings.hides_relative_path(Path::new("Archive.md")));
    assert!(settings.hides_relative_path(Path::new("Archive/Page.md")));
    assert!(!settings.hides_relative_path(Path::new("Home.md")));
}

#[test]
fn template_loading_excludes_front_matter_and_reports_unavailable() {
    let temp = TempDir::new("notebook-settings-template");
    let config = parse_config("[page]\ntemplate = \"Templates/Page\"\n")
        .unwrap()
        .config;
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &config);
    assert_eq!(
        settings.load_template(temp.path()),
        PageTemplateResolution::Unavailable {
            path: PathBuf::from("Templates/Page.md"),
        }
    );
    assert_eq!(
        settings.load_template(temp.path()).unavailable_path(),
        Some(Path::new("Templates/Page.md"))
    );

    temp.write(
        "Templates/Page.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Page\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-01T00:00:00+00:00\n---\n## Notes\nBody\n",
    );
    let loaded = settings.load_template(temp.path());
    assert_eq!(
        loaded,
        PageTemplateResolution::Body("## Notes\nBody\n".to_owned())
    );
    assert_eq!(loaded.body(), Some("## Notes\nBody\n"));

    temp.write("Templates/Page.md", "---\nbroken: [\n---\nBody\n");
    assert!(matches!(
        settings.load_template(temp.path()),
        PageTemplateResolution::Unavailable { .. }
    ));

    temp.write("Templates/Page.md", "---\ntitle: Plain\n---\n## Notes\n");
    assert_eq!(
        settings.load_template(temp.path()),
        PageTemplateResolution::Unavailable {
            path: PathBuf::from("Templates/Page.md"),
        }
    );

    let no_template =
        NotebookSettings::resolve(&RequestedPreferences::default(), &NotebookConfig::default());
    assert_eq!(
        no_template.load_template(temp.path()),
        PageTemplateResolution::NotConfigured
    );
}

#[test]
fn ignored_template_is_rejected_at_parse_and_never_loaded() {
    let temp = TempDir::new("notebook-settings-ignored-template");
    temp.write("Archive/Template.md", "## Hidden\n");
    let loaded = parse_config(
        "ignored_folders = [\"Archive\"]\n[page]\ntemplate = \"Archive/Template.md\"\n",
    )
    .unwrap();
    assert_eq!(loaded.diagnostics.len(), 1);
    assert_eq!(loaded.diagnostics[0].key, "page.template");
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &loaded.config);
    assert_eq!(settings.page_template(), None);
    assert_eq!(
        settings.load_template(temp.path()),
        PageTemplateResolution::NotConfigured
    );
}

#[test]
fn template_unavailable_when_symlinked() {
    let temp = TempDir::new("notebook-settings-symlink-template");
    temp.write("Real.md", "Body\n");
    std::os::unix::fs::symlink(temp.path().join("Real.md"), temp.path().join("Link.md")).unwrap();
    let config = parse_config("[page]\ntemplate = \"Link.md\"\n")
        .unwrap()
        .config;
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &config);
    assert!(matches!(
        settings.load_template(temp.path()),
        PageTemplateResolution::Unavailable { .. }
    ));
    let _ = fs::remove_file(temp.path().join("Link.md"));
}
