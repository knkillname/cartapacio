//! Helper tests for Resource Explorer presentation and formatting.

use super::view::{format_size, resource_kind, resource_summary};
use super::{
    ResourceView, resource_error_message, resource_inline_error, resource_rename_failure_uses_toast,
};
use cartapacio::notebook::{NoteManagementError, PathProblem};
use std::io;
use std::path::Path;
use std::path::PathBuf;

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
        "Image · 2.0\u{a0}kB"
    );
    assert_eq!(
        resource_summary(Path::new("notes.txt"), 512),
        "File · 512 bytes"
    );
}

#[test]
fn resource_sizes_use_compact_binary_units() {
    assert_eq!(format_size(0), "0 bytes");
    assert_eq!(format_size(1023), "1.0\u{a0}kB");
    assert_eq!(format_size(2048), "2.0\u{a0}kB");
    assert_eq!(format_size(1024 * 1024), "1.0\u{a0}MB");
    assert_eq!(format_size(1024 * 1024 * 1024), "1.1\u{a0}GB");
}

#[test]
fn rename_inline_errors_identify_collisions_and_invalid_names() {
    assert!(resource_inline_error(&NoteManagementError::AlreadyExists).contains("already exists"));
    assert_eq!(
        resource_inline_error(&NoteManagementError::InvalidPath {
            problem: PathProblem::Hidden(PathBuf::from("X/.photo.jpg")),
        }),
        "Invalid name: hidden entries are not allowed"
    );
    assert_eq!(
        resource_inline_error(&NoteManagementError::InvalidPath {
            problem: PathProblem::Symlink(PathBuf::from("X/link")),
        }),
        "Invalid name: symbolic links are not allowed"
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
            problem: PathProblem::Hidden(PathBuf::from("X/.photo.jpg")),
        }
    ));
}

#[test]
fn resource_errors_map_path_problems_and_io_failures_to_complete_messages() {
    let hidden = NoteManagementError::InvalidPath {
        problem: PathProblem::HiddenResource(PathBuf::from(".hide")),
    };
    assert_eq!(
        resource_error_message(&hidden),
        "Invalid resource name: hidden entries are not allowed"
    );
    let symlink = NoteManagementError::InvalidPath {
        problem: PathProblem::Symlink(PathBuf::from("X/link")),
    };
    assert_eq!(
        resource_error_message(&symlink),
        "Invalid resource name: symbolic links are not allowed"
    );
    let not_markdown = NoteManagementError::InvalidPath {
        problem: PathProblem::NotMarkdown(PathBuf::from("X/page.txt")),
    };
    assert_eq!(
        resource_error_message(&not_markdown),
        "Invalid resource name"
    );
    let io_error = NoteManagementError::Io {
        path: PathBuf::from("X/photo.jpg"),
        source: io::Error::other("disk full"),
    };
    assert_eq!(
        resource_error_message(&io_error),
        "Couldn’t update resource: disk full"
    );
}
