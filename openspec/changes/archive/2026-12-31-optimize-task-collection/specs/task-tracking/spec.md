# Spec Delta

## ADDED Requirements

### Requirement: Cached lexical task extraction
Task aggregation MUST use a linear code-fence-aware lexical scan or validated cached per-page task summary instead of full Markdown AST parsing of every note body. Task summaries MUST be invalidated on save, delete, rename, completion, or external change and MUST preserve exact task syntax, code-block exclusion, marker offsets, ordering, and ignored-folder rules.

#### Scenario: Unrelated large notes are not parsed for tasks
- **WHEN** a note contains no candidate task marker or is a multi-megabyte body without tasks
- **THEN** task collection skips full Markdown parsing and produces no false tasks

#### Scenario: Cached tasks accelerate repeated collection
- **WHEN** Tasks view collects tasks from an open notebook with a valid per-page task cache
- **THEN** unchanged pages reuse cached task entries and only changed or new pages are rescanned, producing the same pending/done task list and marker offsets

#### Scenario: Task cache invalidates after mutations
- **WHEN** a task is completed, a note is saved or deleted, or an external change updates a note
- **THEN** the next collection reflects the new task state, offsets, and absence without stale entries

#### Scenario: Code fences and non-task lines stay excluded
- **WHEN** a note contains `- [ ]` examples inside fenced/indented code blocks or checkbox-like paragraph text
- **THEN** those lines are excluded exactly as before and completion markers remain byte-safe
