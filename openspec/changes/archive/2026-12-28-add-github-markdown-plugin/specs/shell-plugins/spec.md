# Spec Delta

## ADDED Requirements

### Requirement: Built-in GitHub Markdown plugin
The compiled shell plugin registry MUST include an available notebook-scoped `github-markdown` plugin labeled `GitHub Markdown`, enabled by default, with localized label and description in every shipped locale. Its enablement MUST control the GitHub-style Markdown profile in Read view; disabling it MUST immediately restore existing Markdown fallback behavior without modifying note bytes.

#### Scenario: GitHub Markdown plugin is registered enabled
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** `github-markdown` is available, notebook-scoped, labeled `GitHub Markdown`, and active by default

#### Scenario: Localized plugin identity
- **WHEN** the interface is shown in English, Spanish, French, German, Brazilian Portuguese, or Italian
- **THEN** the plugin label and description appear translated in that locale without a trailing period

#### Scenario: Notebook override disables GitHub Markdown immediately
- **WHEN** the active notebook sets `[plugins] github-markdown = false` while the app-wide preference is enabled, or the user disables it in Notebook Settings
- **THEN** GitHub-only syntax immediately falls back to existing Markdown behavior for that notebook, the override is persisted only in `cartapacio.toml`, and note files remain unchanged

#### Scenario: Notebook override re-enables GitHub Markdown immediately
- **WHEN** the user enables the GitHub Markdown plugin in Notebook Settings
- **THEN** `cartapacio.toml` or effective notebook state enables the plugin and Read view shows GitHub Markdown elements again without restarting or modifying note files

#### Scenario: Disabling preserves open page content
- **WHEN** the user disables the GitHub Markdown plugin while a page with GitHub syntax is displayed
- **THEN** the page re-renders with existing Markdown fallback behavior, the selection and note bytes stay intact, and no dialog is opened
