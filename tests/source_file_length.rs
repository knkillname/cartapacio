//! Repository-wide lint enforcing a 1000-line maximum for Rust source files.
//!
//! The check walks the workspace while ignoring generated and local scratch
//! directories (`.git`, `target`, and `tmp`) so every tracked or newly created
//! Rust file is covered without reading build artifacts.

use std::fs;
use std::path::{Path, PathBuf};

/// Maximum number of lines permitted in any repository Rust source file.
const MAX_LINES: usize = 1000;

/// Directories that are generated, VCS metadata, or local scratch space.
const SKIPPED_DIRECTORIES: [&str; 3] = [".git", "target", "tmp"];

/// Collects Rust source files below a directory without following symlinks.
fn collect_rust_files(directory: &Path, files: &mut Vec<PathBuf>) {
    let entries = fs::read_dir(directory)
        .unwrap_or_else(|error| panic!("failed to read {}: {error}", directory.display()));
    for entry in entries {
        let entry = entry.unwrap_or_else(|error| {
            panic!("failed to read entry in {}: {error}", directory.display())
        });
        let file_type = entry.file_type().unwrap_or_else(|error| {
            panic!("failed to inspect {}: {error}", entry.path().display())
        });
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            let name = entry.file_name();
            if name
                .to_str()
                .is_some_and(|name| SKIPPED_DIRECTORIES.contains(&name))
            {
                continue;
            }
            collect_rust_files(&path, files);
        } else if path.extension().is_some_and(|extension| extension == "rs") {
            files.push(path);
        }
    }
}

/// Reports each Rust file longer than [`MAX_LINES`] with its relative path and size.
fn line_limit_violations(root: &Path) -> Vec<String> {
    let mut files = Vec::new();
    collect_rust_files(root, &mut files);
    files.sort();
    files
        .into_iter()
        .filter_map(|path| {
            let source = fs::read_to_string(&path)
                .unwrap_or_else(|error| panic!("failed to read {}: {error}", path.display()));
            let line_count = source.lines().count();
            (line_count > MAX_LINES).then(|| {
                let relative = path.strip_prefix(root).unwrap_or(&path);
                format!(
                    "{} has {line_count} lines (maximum is {MAX_LINES})",
                    relative.display()
                )
            })
        })
        .collect()
}

#[test]
fn rust_sources_stay_within_line_limit() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let violations = line_limit_violations(root);
    assert!(
        violations.is_empty(),
        "Rust source files exceed the {MAX_LINES}-line limit:\n{}",
        violations.join("\n")
    );
}
