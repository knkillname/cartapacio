//! Helper tests for Resource Explorer presentation and formatting.

use super::view::{format_size, resource_kind, resource_summary};
use super::{ResourceView, resource_inline_error, resource_rename_failure_uses_toast};
use cartapacio::notebook::NoteManagementError;
use std::io;
use std::path::Path;

#[test]
fn resource_view_defaults_to_grid_and_switches_presentations() {
    assert_eq!(ResourceView::default(), ResourceView::Grid);
    assert_ne!(ResourceView::Grid, ResourceView::List);
}

#[test]
fn resource_kind_and_summary_distinguish_images_from_other_files() {
    assert_eq!(resource_kind(Path::new("photo.JPG")), "Image");
    assert_eq!(resource_kind(Path::new("diagram.svg")), "Image");
    assert_eq!(resource_kind(Path::new("report.pdf")), "File");
    assert_eq!(
        resource_summary(Path::new("photo.png"), 2048),
        "Image · 2.0 KB"
    );
    assert_eq!(
        resource_summary(Path::new("notes.txt"), 512),
        "File · 512 B"
    );
}

#[test]
fn resource_sizes_use_compact_binary_units() {
    assert_eq!(format_size(0), "0 B");
    assert_eq!(format_size(1023), "1023 B");
    assert_eq!(format_size(1024), "1.0 KB");
    assert_eq!(format_size(10 * 1024), "10 KB");
    assert_eq!(format_size(1024 * 1024), "1.0 MB");
    assert_eq!(format_size(1024 * 1024 * 1024), "1.0 GB");
}

#[test]
fn rename_inline_errors_identify_collisions_and_invalid_names() {
    assert!(resource_inline_error(&NoteManagementError::AlreadyExists).contains("already exists"));
    assert!(
        resource_inline_error(&NoteManagementError::InvalidPath {
            reason: "hidden path is not allowed".to_owned(),
        })
        .contains("Invalid name")
    );
}

#[test]
fn rename_failure_feedback_uses_toast_only_for_runtime_errors() {
    assert!(resource_rename_failure_uses_toast(
        &NoteManagementError::Io {
            path: Path::new("X/photo.jpg").to_path_buf(),
            source: io::Error::other("move failed"),
        }
    ));
    assert!(!resource_rename_failure_uses_toast(
        &NoteManagementError::AlreadyExists
    ));
    assert!(!resource_rename_failure_uses_toast(
        &NoteManagementError::InvalidPath {
            reason: "hidden path is not allowed".to_owned(),
        }
    ));
}
