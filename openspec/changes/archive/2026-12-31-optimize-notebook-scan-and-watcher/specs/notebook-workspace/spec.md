# Spec Delta

## ADDED Requirements

### Requirement: Efficient deterministic discovery and watcher setup
Notebook folder discovery MUST construct its deterministic page tree with indexed per-directory matching and no redundant subtree sorting, and MUST preserve cancellation, marker validation, hidden/ignored/symlink exclusion, and metadata-cache reuse. Desktop watcher setup MUST avoid duplicate full-tree walks and excessive per-directory watcher creation while preserving debounced event semantics.

#### Scenario: Folder-content pairing is constant-time per entry
- **WHEN** a notebook directory contains many Markdown files and subdirectories
- **THEN** scan pairs content files with same-named folders through indexed lookup rather than repeated linear searches and returns the same deterministic hierarchy

#### Scenario: Ignored and unsafe entries remain excluded
- **WHEN** directories contain hidden files, symlinks, ignored folders, malformed Markdown, or unmanaged assets
- **THEN** discovery excludes them exactly as before and never mutates or creates notebook files

#### Scenario: Watcher setup avoids duplicate traversal
- **WHEN** a large folder workspace starts watching
- **THEN** initial known-path discovery and directory attachment share one traversal or equivalent bounded work, handle watcher errors/overflow with fallback coalesced reconcile, and preserve debounce/suppression batch semantics
