//! Unit tests for localization helpers and placeholder formatting.

use std::fs;

use chrono::DateTime;

use super::format::substitute;
use super::{format_timestamp, resolve_locale_dir, t, tf, tn, tnf};
use crate::test_support::TempDir;

#[test]
fn writes_localized_strings_into_ignored_output_only() {
    let root = TempDir::new("i18n-locale-resolution");
    let executable = root.path().join("prefix/bin");
    let installed = root.path().join("prefix/share/locale");
    fs::create_dir_all(&executable).expect("create executable dir");
    fs::create_dir_all(&installed).expect("create installed locale dir");

    assert_eq!(
        resolve_locale_dir(Some(root.path()), Some(&executable), None),
        Some(root.path().to_path_buf())
    );
    assert_eq!(
        resolve_locale_dir(None, Some(&executable), None),
        Some(executable.join("../share/locale"))
    );
}

#[test]
fn falls_back_to_extracted_and_development_locale_dirs() {
    let root = TempDir::new("i18n-locale-fallback");
    let executable = root.path().join("package");
    let extracted = executable.join("share/locale");
    let development = root.path().join("target/locale");
    fs::create_dir_all(&executable).expect("create executable dir");
    fs::create_dir_all(&extracted).expect("create extracted locale dir");
    fs::create_dir_all(&development).expect("create development locale dir");

    assert_eq!(
        resolve_locale_dir(None, Some(&executable), Some(&development)),
        Some(extracted)
    );
    fs::remove_dir_all(executable.join("share")).expect("remove extracted locale dir");
    assert_eq!(
        resolve_locale_dir(None, Some(&executable), Some(&development)),
        Some(development)
    );
    assert_eq!(resolve_locale_dir(None, None, None), None);
}

#[test]
fn formats_sequential_and_positional_placeholders() {
    let args: [&dyn std::fmt::Display; 2] = [&"home.md", &12];
    assert_eq!(substitute("Open %s", &args[..1]), "Open home.md");
    assert_eq!(
        substitute("Open %1$s on page %2$d", &args),
        "Open home.md on page 12"
    );
    assert_eq!(substitute("Page %2$d: %1$s", &args), "Page 12: home.md");
}

#[test]
fn keeps_percent_escapes_and_unmatched_placeholders() {
    let args: [&dyn std::fmt::Display; 1] = [&"done"];
    assert_eq!(substitute("100%% %s", &args), "100% done");
    assert_eq!(
        substitute("Missing %2$s and %s", &args),
        "Missing %2$s and done"
    );
    assert_eq!(substitute("Trailing %", &[]), "Trailing %");
    assert_eq!(substitute("Literal 10%q", &args), "Literal 10%q");
}

#[test]
fn english_fallback_without_loaded_catalog() {
    assert_eq!(t("Preferences"), "Preferences");
    assert_eq!(tn("One page", "%d pages", 1), "One page");
    assert_eq!(tn("One page", "%d pages", 2), "%d pages");
    assert_eq!(tf("Open %1$s", &[&"home.md"]), "Open home.md");
    assert_eq!(tnf("One page in %1$s", "%1$s pages", 2, &[&2]), "2 pages");
}

#[test]
fn formats_timestamps_for_localized_display() {
    let timestamp = DateTime::parse_from_rfc3339("2026-12-15T10:00:00+00:00").unwrap();
    let formatted = format_timestamp(timestamp);
    assert_ne!(formatted, timestamp.to_rfc3339());
    assert!(formatted.contains(':'));
}
