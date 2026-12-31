# Spec Delta

## MODIFIED Requirements

### Requirement: Open today's journal note
While the `journal` shell plugin is active, the application MUST provide a `Today’s Journal` action in the primary menu above the sidebar list with `Ctrl+J`, opening an existing note for today's local date in Read view unchanged or creating a new one with the date derived from the filename as its title, managed timestamps, and no YAML `title`, and opening it in Edit view.

#### Scenario: Existing journal note opens
- **WHEN** the user activates `Today’s Journal` or presses `Ctrl+J` and today's journal note already exists
- **THEN** that note opens in Read view with its existing content unchanged

#### Scenario: Missing journal note is created
- **WHEN** the user activates `Today’s Journal` or presses `Ctrl+J` and today's journal note does not exist
- **THEN** the note is created at the journal path with the date as its filename-derived title, valid `created` and `updated` front matter without `title`, and opens in Edit view
