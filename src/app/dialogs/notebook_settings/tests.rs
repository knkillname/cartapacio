use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use super::controls::{claim_choose_mnemonic, feature_subtitle};
use super::model::{
    ConfigEditEffect, OverrideRowState, can_open_notebook_settings, capability_group_title,
    capability_row_states, config_edit_effect, dialog_title, ignored_group_title, own_group_title,
    page_title, plugin_group_title, plugin_row_states,
};
use super::paths::{
    ignored_folder_candidates, journal_folder_candidates, template_page_candidates,
};
use cartapacio::capabilities::RequestedPreferences;
use cartapacio::notebook::config::{ConfigEdit, parse_config, update_config};
use cartapacio::notebook::settings::NotebookSettings;
use cartapacio::notebook::{scan_notebook, scan_notebook_with_ignored};
use cartapacio::plugins::{JOURNAL_ID, TASKS_EXPLORER_ID};

use crate::app::mnemonics::{MnemonicAllocator, mnemonic_label};

struct TempDir {
    path: PathBuf,
}

impl TempDir {
    fn new(label: &str) -> Self {
        static NEXT_ID: AtomicU64 = AtomicU64::new(0);
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "cartapacio-app-test-{label}-{}-{id}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).unwrap();
        Self { path }
    }

    fn path(&self) -> &std::path::Path {
        &self.path
    }

    fn write(&self, relative: &str, contents: &str) {
        let path = self.path.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, contents).unwrap();
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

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
fn chooser_buttons_allocate_unique_access_keys_and_keep_plain_accessible_labels() {
    let mut mnemonics = MnemonicAllocator::new();
    assert_eq!(mnemonics.claim("Journal Folder", Some('F')), Some('F'));
    assert_eq!(claim_choose_mnemonic(&mut mnemonics), Some('h'));
    assert_eq!(mnemonics.claim("Page Template", Some('P')), Some('P'));
    assert_eq!(mnemonics.claim("Clear", Some('C')), Some('C'));
    assert_eq!(claim_choose_mnemonic(&mut mnemonics), Some('s'));

    assert_eq!(mnemonic_label("Choose…", Some('h')), "C_hoose…");
    assert_eq!(mnemonic_label("Choose…", Some('s')), "Choo_se…");
    assert_eq!(
        mnemonic_label("Choose…", Some('h')).replace('_', ""),
        "Choose…"
    );
    assert_eq!(
        mnemonic_label("Choose…", Some('s')).replace('_', ""),
        "Choose…"
    );
}

#[test]
fn notebook_settings_dialog_metadata_and_open_guard_cover_groups_and_menu_state() {
    assert_eq!(dialog_title(), "Notebook Settings");
    assert_eq!(page_title(), "Notebook");
    assert_eq!(
        [
            own_group_title(),
            ignored_group_title(),
            capability_group_title(),
            plugin_group_title(),
        ],
        ["Notebook", "Ignored Folders", "Capabilities", "Plugins"]
    );
    assert!(!can_open_notebook_settings(false));
    assert!(can_open_notebook_settings(true));
}

#[test]
fn feature_override_edit_updates_effective_state_and_requests_live_refresh() {
    let temp = TempDir::new("notebook-settings-live-overrides");
    let capability_edit = ConfigEdit::SetCapabilityOverride {
        id: "mermaid".to_owned(),
        enabled: false,
    };
    assert_eq!(
        config_edit_effect(&capability_edit),
        ConfigEditEffect::FeatureOverrides
    );
    let loaded = update_config(temp.path(), &capability_edit).unwrap();
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &loaded.config);
    assert!(!settings.features().is_active("mermaid"));
    assert!(settings.is_capability_overridden("mermaid"));

    let plugin_edit = ConfigEdit::SetPluginOverride {
        id: TASKS_EXPLORER_ID.to_owned(),
        enabled: false,
    };
    assert_eq!(
        config_edit_effect(&plugin_edit),
        ConfigEditEffect::FeatureOverrides
    );
    let loaded = update_config(temp.path(), &plugin_edit).unwrap();
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &loaded.config);
    assert!(!settings.plugins().is_active(TASKS_EXPLORER_ID));
    assert!(settings.is_plugin_overridden(TASKS_EXPLORER_ID));

    let reset_edit = ConfigEdit::RemoveCapabilityOverride {
        id: "mermaid".to_owned(),
    };
    assert_eq!(
        config_edit_effect(&reset_edit),
        ConfigEditEffect::FeatureOverrides
    );
    let loaded = update_config(temp.path(), &reset_edit).unwrap();
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &loaded.config);
    assert!(settings.features().is_active("mermaid"));
    assert!(!settings.is_capability_overridden("mermaid"));
}

#[test]
fn journal_plugin_override_updates_live_and_preserves_journal_notes() {
    let temp = TempDir::new("notebook-settings-journal-override");
    let journal_contents = "---\ntitle: 2026-12-14\n---\n# 2026-12-14\nBody\n";
    temp.write("Journal/2026/12/2026-12-14.md", journal_contents);

    let edit = ConfigEdit::SetPluginOverride {
        id: JOURNAL_ID.to_owned(),
        enabled: false,
    };
    assert_eq!(
        config_edit_effect(&edit),
        ConfigEditEffect::FeatureOverrides
    );
    let loaded = update_config(temp.path(), &edit).unwrap();
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &loaded.config);
    assert!(settings.is_plugin_overridden(JOURNAL_ID));
    assert!(!settings.plugins().is_active(JOURNAL_ID));
    assert!(settings.features().is_active("toc"));
    let rows = plugin_row_states(&settings);
    let journal = rows
        .iter()
        .find(|row| row.id == JOURNAL_ID)
        .expect("journal plugin row");
    assert!(!journal.effective);
    assert!(journal.overridden);
    assert_eq!(
        fs::read_to_string(temp.path().join("Journal/2026/12/2026-12-14.md")).unwrap(),
        journal_contents
    );

    let reset = ConfigEdit::RemovePluginOverride {
        id: JOURNAL_ID.to_owned(),
    };
    assert_eq!(
        config_edit_effect(&reset),
        ConfigEditEffect::FeatureOverrides
    );
    let loaded = update_config(temp.path(), &reset).unwrap();
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &loaded.config);
    assert!(!settings.is_plugin_overridden(JOURNAL_ID));
    assert!(settings.plugins().is_active(JOURNAL_ID));
}

#[test]
fn ignored_folder_edit_rescans_and_hides_open_page() {
    let temp = TempDir::new("notebook-settings-live-ignored");
    temp.write(
        "Home.md",
        "---\nmime: application/x-cartapacio-note\n---\n# Home\n",
    );
    temp.write(
        "Archive/Page.md",
        "---\nmime: application/x-cartapacio-note\n---\n# Page\n",
    );
    let before = scan_notebook(temp.path()).unwrap();
    assert!(before.find_page(Path::new("Archive/Page")).is_some());

    let edit = ConfigEdit::AddIgnoredFolder("Archive".to_owned());
    assert_eq!(config_edit_effect(&edit), ConfigEditEffect::IgnoredFolders);
    let loaded = update_config(temp.path(), &edit).unwrap();
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &loaded.config);
    assert!(settings.hides_relative_path(Path::new("Archive/Page.md")));
    let after =
        scan_notebook_with_ignored(temp.path(), settings.ignored_folders()).expect("rescan");
    assert!(after.find_page(Path::new("Archive/Page")).is_none());
    assert!(after.find_page(Path::new("Home")).is_some());
    assert!(temp.path().join("Archive/Page.md").is_file());
}

#[test]
fn generated_row_states_map_effective_state_and_overrides() {
    let preferences = RequestedPreferences::default();
    let config =
        parse_config("[capabilities]\nmermaid = false\n[plugins]\ntasks-explorer = false\n")
            .unwrap()
            .config;
    let settings = NotebookSettings::resolve(&preferences, &config);
    let capabilities = capability_row_states(&settings);
    let mermaid = capabilities
        .iter()
        .find(|row| row.id == "mermaid")
        .expect("mermaid row");
    assert_eq!(
        mermaid,
        &OverrideRowState {
            id: "mermaid".to_owned(),
            label: "Mermaid Diagrams".to_owned(),
            description: mermaid.description.clone(),
            effective: false,
            available: true,
            reason: None,
            overridden: true,
        }
    );
    let math = capabilities
        .iter()
        .find(|row| row.id == "math")
        .expect("math row");
    assert!(math.effective);
    assert!(!math.overridden);
    let plugins = plugin_row_states(&settings);
    let tasks = plugins
        .iter()
        .find(|row| row.id == TASKS_EXPLORER_ID)
        .expect("tasks row");
    assert!(!tasks.effective);
    assert!(tasks.overridden);

    let inherited_config = parse_config("").unwrap().config;
    let inherited = NotebookSettings::resolve(&preferences, &inherited_config);
    let reset_mermaid = capability_row_states(&inherited)
        .into_iter()
        .find(|row| row.id == "mermaid")
        .expect("mermaid row");
    assert!(reset_mermaid.effective);
    assert!(!reset_mermaid.overridden);
}

#[test]
fn picker_candidates_stay_inside_visible_notebook_content() {
    let temp = TempDir::new("notebook-settings-candidates");
    temp.write(
        "Home.md",
        "---\nmime: application/x-cartapacio-note\n---\n# Home\n",
    );
    temp.write(
        "Projects/Plan.md",
        "---\nmime: application/x-cartapacio-note\n---\n# Plan\n",
    );
    temp.write(
        "Projects/Template.md",
        "---\nmime: application/x-cartapacio-note\n---\n## Notes\n",
    );
    temp.write(
        "Archive/Old.md",
        "---\nmime: application/x-cartapacio-note\n---\n# Old\n",
    );
    temp.write("Broken.md", "---\nbroken: [\n---\n");
    let config = parse_config(
        "initial_page = \"Home.md\"\nignored_folders = [\"Archive\"]\n[journal]\nfolder = \"Projects\"\n",
    )
    .unwrap()
    .config;
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &config);
    let notebook = scan_notebook(temp.path()).unwrap();
    let folders = journal_folder_candidates(&notebook, &settings);
    assert!(folders.contains(&PathBuf::from("Projects")));
    assert!(!folders.contains(&PathBuf::from("Archive")));
    assert!(!folders.contains(&PathBuf::from("")));

    let templates = template_page_candidates(&notebook, &settings);
    assert!(templates.contains(&PathBuf::from("Projects/Template.md")));
    assert!(templates.contains(&PathBuf::from("Projects/Plan.md")));
    assert!(!templates.contains(&PathBuf::from("Broken.md")));
    assert!(!templates.contains(&PathBuf::from("Archive/Old.md")));

    let ignored = ignored_folder_candidates(&notebook, &config, &settings);
    assert!(!ignored.contains(&PathBuf::from("Projects")));
    assert!(!ignored.contains(&PathBuf::from("Archive")));
    assert_eq!(ignored, Vec::<PathBuf>::new());

    let empty_config = parse_config("ignored_folders = [\"Archive\"]\n")
        .unwrap()
        .config;
    let empty_settings = NotebookSettings::resolve(&RequestedPreferences::default(), &empty_config);
    let noted = scan_notebook(temp.path()).unwrap();
    let ignored = ignored_folder_candidates(&noted, &empty_config, &empty_settings);
    assert!(ignored.contains(&PathBuf::from("Projects")));
    assert!(!ignored.contains(&PathBuf::from("Archive")));
}

#[test]
fn choice_filters_ignore_broken_template_and_hidden_folders() {
    let temp = TempDir::new("notebook-settings-candidates-skip");
    temp.write(
        "Empty/Note.md",
        "---\nmime: application/x-cartapacio-note\n---\n# Note\n",
    );
    temp.write(
        "Hidden.md",
        "---\nmime: application/x-cartapacio-note\n---\n# Hidden\n",
    );
    let config = parse_config("ignored_folders = []\n").unwrap().config;
    let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &config);
    let notebook = scan_notebook(temp.path()).unwrap();
    assert_eq!(
        journal_folder_candidates(&notebook, &settings),
        vec![PathBuf::from("Empty")]
    );
    assert_eq!(
        template_page_candidates(&notebook, &settings),
        vec![PathBuf::from("Empty/Note.md"), PathBuf::from("Hidden.md")]
    );
    assert_eq!(
        ignored_folder_candidates(&notebook, &config, &settings),
        vec![PathBuf::from("Empty")]
    );
}
