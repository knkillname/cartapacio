# notebook-workspace Specification

## Purpose
Opens and validates a local folder as a notebook and discovers its non-hidden folder hierarchy and Markdown notes for the application.

## Requirements

### Requirement: Open an existing notebook folder
The application MUST let the user choose an existing local folder and load it as the active notebook.

#### Scenario: Existing folder opens
- **WHEN** the user selects an existing readable folder as a notebook
- **THEN** the application loads its folders and Markdown notes as the active notebook

#### Scenario: Unreadable folder is rejected
- **WHEN** the user selects a folder that cannot be read
- **THEN** the application shows an error and leaves the previous notebook state unchanged

### Requirement: Start a notebook in an empty folder
The application MUST accept an existing empty folder as a new notebook without creating extra configuration or manifest files.

#### Scenario: Empty folder becomes a notebook
- **WHEN** the user selects an empty folder as a notebook
- **THEN** the notebook opens with an empty note index and the empty-notebook state is available

### Requirement: Discover notebook folder hierarchy
The application MUST treat non-hidden folders as notebook sections and non-hidden `.md` files as notes, ignoring other files and entries.

#### Scenario: Nested folders are discovered
- **WHEN** the notebook contains nested folders with Markdown notes
- **THEN** each folder is discovered as a nested section containing its notes

#### Scenario: Other entries are ignored
- **WHEN** a notebook folder contains non-Markdown files, hidden files, or hidden folders
- **THEN** those entries do not appear as notebook sections or notes

### Requirement: Deterministic notebook ordering
Notebook sections and notes MUST be ordered deterministically with folders before notes and each group sorted alphabetically case-insensitively.

#### Scenario: Sidebar data has stable order
- **WHEN** a notebook has mixed folders and notes with different letter casing
- **THEN** folders and notes are returned in a stable case-insensitive order with folders first
