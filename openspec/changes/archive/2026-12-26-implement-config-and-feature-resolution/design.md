# Design

## Context

Configuration is plain TOML without a version field. Invalid per-key values must not discard unrelated valid settings or rewrite the file. The feature registry is static first-party TypeScript compiled into the app, with capability and notebook-scoped plugin overrides in notebooks and global plugins only in Preferences.

## Decisions

- Use `smol-toml` for parsing/validation and a span/line-based pure editor for surgical updates; comments and unrelated lines stay untouched. All writes happen atomically later through the storage adapter.
- Diagnostics are structured (`key` + `problem`) and localized by presentation code; parsing malformed TOML fails cleanly without modifying input.
- Static descriptors expose stable kebab-case ids, defaults, availability, scope, and localized-ready source labels/descriptions. `RequestedPreferences` stores boolean overrides; `FeatureSet` and `ShellPluginSet` resolve active ids from requested + available.
- Keep config path normalization inside core so ignored-folder matching is reused by scanning, links, resources, and settings.

## Diagram

```mermaid
classDiagram
    class ConfigParser {
      +parseNotebookConfig(text)
      +normalizeMarkdownPath()
      +normalizeFolderPath()
    }
    class ConfigEditor {
      +applyConfigEdit(text, edit)
    }
    class FeatureRegistry {
      +CAPABILITIES
      +SHELL_PLUGINS
      +validateDescriptors()
    }
    class SettingsResolver {
      +resolveSettings(requested, config)
    }
    ConfigEditor --> ConfigParser
    SettingsResolver --> ConfigParser
    SettingsResolver --> FeatureRegistry
```

Config parsing stays separate from edit planning and feature resolution, and all consumers depend on pure core interfaces (SRP/DIP/KISS).

## Risks

- TOML arrays spanning multiple lines need careful scanner logic; tests cover inline and table updates and preserve trailing comments.
- Unknown ids and non-boolean overrides are ignored with diagnostics; tests enforce this.
