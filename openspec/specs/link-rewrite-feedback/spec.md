# link-rewrite-feedback Specification

## Purpose

Give page and section rewrites observable progress, safe interaction gating, and accurate completion, rollback, and raw-HTML feedback.

## Requirements

### Requirement: Rewrite progress callbacks

Rename and move services SHALL accept an optional progress callback and SHALL
report progress as completed pages over total pages.

#### Scenario: Reporting progress

- **WHEN** a rewrite processes three pages with a callback
- **THEN** the callback receives monotonic `(done, total)` pairs ending at `(3, 3)`

#### Scenario: Skipping progress

- **WHEN** no callback is supplied
- **THEN** the rewrite still completes normally

### Requirement: Delayed progress bar

The window SHALL reveal a thin progress bar only when a rewrite is still running
after the configured delay. Fast rewrites SHALL NOT reveal it.

#### Scenario: Fast rewrite

- **WHEN** a rewrite finishes before the delay
- **THEN** the progress bar stays hidden

#### Scenario: Slow rewrite

- **WHEN** a rewrite is still running when the delay expires
- **THEN** the progress bar is visible until the rewrite finishes

### Requirement: Busy interaction gating

While a rewrite runs, editing, searching, page actions, new-page creation, and
sidebar navigation SHALL be insensitive.

#### Scenario: Rewrite in progress

- **WHEN** a slow rewrite is running
- **THEN** the edit toggle and sidebar list are insensitive

#### Scenario: Rewrite completes

- **WHEN** the rewrite succeeds or fails
- **THEN** the controls become sensitive again

### Requirement: Completion feedback

A successful rewrite SHALL show a toast with link and page counts and SHALL
rescan the vault and open the destination.

#### Scenario: Completing a rename

- **WHEN** a rename succeeds
- **THEN** a toast reports "N links updated in M pages" and the renamed page opens

### Requirement: Failure banner

A failed rewrite SHALL leave the vault unchanged and SHALL reveal a persistent
banner stating that changes were rolled back.

#### Scenario: Failing a rewrite

- **WHEN** the operation raises an error
- **THEN** the original files remain and the banner reports the rollback

### Requirement: Unmanaged-link report

Rewrites SHALL collect raw HTML links they leave untouched and SHALL present
them in a dialog when any exist.

#### Scenario: Finding raw HTML

- **WHEN** an affected page contains a raw HTML link
- **THEN** the completion report lists it and the link is not rewritten
