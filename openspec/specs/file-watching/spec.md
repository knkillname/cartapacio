# file-watching Specification

## Purpose

Notify Cartapacio about external Wiki Folder changes as debounced batches while ignoring hidden paths, symbolic links, and self-generated writes.

## Requirements

### Requirement: Start and stop watching

The watcher SHALL monitor the vault recursively after `start` and SHALL stop
delivering events after `stop`. Starting twice SHALL not duplicate monitors.

#### Scenario: Starting a watcher

- **WHEN** a watcher starts on a vault with nested directories
- **THEN** changes in the root and nested directories are observed

#### Scenario: Stopping a watcher

- **WHEN** a running watcher stops
- **THEN** later filesystem changes produce no events

### Requirement: Classify file events

The watcher SHALL report created, modified, deleted, and moved events with the
vault-relative path of the affected entry.

#### Scenario: Creating a file

- **WHEN** a new page file appears
- **THEN** the batch contains a created event for its path

#### Scenario: Modifying a file

- **WHEN** an existing page file changes
- **THEN** the batch contains a modified event for its path

#### Scenario: Deleting a file

- **WHEN** a page file is removed
- **THEN** the batch contains a deleted event for its path

#### Scenario: Moving a file

- **WHEN** a page file is renamed
- **THEN** the batch contains a moved event

### Requirement: Debounce and batch

Events that arrive close together SHALL be delivered as one batch after a short
quiet period. Draining SHALL return every undelivered event and clear the
buffer.

#### Scenario: Batching a burst

- **WHEN** several files change in quick succession
- **THEN** one callback or drain result contains all of them

#### Scenario: Draining clears the buffer

- **WHEN** events are drained once
- **THEN** a second drain returns no previously drained events

### Requirement: Recursive directory tracking

The watcher SHALL add monitors for directories created inside the vault and
SHALL release monitors for directories that disappear.

#### Scenario: Watching a new directory

- **WHEN** a directory is created after start
- **THEN** files created inside it are observed

#### Scenario: Releasing a deleted directory

- **WHEN** a monitored directory is deleted
- **THEN** its monitors are released

### Requirement: Self-write suppression

The watcher SHALL suppress events for a path recorded through its suppression
API during a short self-write window.

#### Scenario: Suppressing an application write

- **WHEN** a path is suppressed before the application writes it
- **THEN** the resulting events are not delivered

#### Scenario: Suppressing only the self-write

- **WHEN** the same path changes again after the suppression window
- **THEN** the later event is delivered

### Requirement: Skip hidden and linked entries

The watcher SHALL ignore paths with a hidden name component and SHALL not follow
symbolic links.

#### Scenario: Ignoring a hidden file

- **WHEN** `.draft.md` changes
- **THEN** no event is delivered for it

#### Scenario: Ignoring a symbolic link

- **WHEN** a symbolic link is created or changed
- **THEN** no event is delivered for it

### Requirement: GTK-free port

The watcher port and event model SHALL not import Gio, GTK, or Adwaita. Only the
adapter SHALL depend on Gio.

#### Scenario: Importing the port without Gio

- **WHEN** the watcher port is imported in a process without GTK
- **THEN** it imports successfully and does not load `gi`
